import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  discoveryLinks, jwtBearerGrant, maxQueryLength, mcpName,
  paths, scope, siteOrigin, tokenAudience, tokenLifetime, version,
} from "../agent-config.mjs";

const url = (path) => new URL(path, siteOrigin).href;
const rootLink = `<${paths.catalog}>; rel="api-catalog"; type="application/linkset+json"`;
const skillDescription = "Install Audacity Tools and use its local CLI and MCP server to inspect and process audio.";
const mcpCardType = "application/mcp-server-card+json";

function jsonResponse(description, schema, mediaType = "application/json") {
  return { description, content: { [mediaType]: { schema } } };
}

const text = { type: "string" };
const jsonObject = { type: "object" };
const rpcRequest = {
  type: "object",
  required: ["jsonrpc", "method"],
  properties: {
    jsonrpc: { const: "2.0" },
    id: { type: ["string", "number"] },
    method: text,
    params: jsonObject,
  },
};
const jsonBody = (schema) => ({ required: true, content: { "application/json": { schema } } });
const guide = {
  type: "object",
  required: ["url", "title", "language", "markdown"],
  properties: { url: { type: "string", format: "uri" }, title: text, language: text, markdown: text },
};
const protectedResource = {
  resource: siteOrigin,
  resource_name: "Audacity Tools documentation",
  authorization_servers: [siteOrigin],
  scopes_supported: [scope],
  bearer_methods_supported: ["header"],
  resource_documentation: url(paths.docs),
};
const issuerMetadata = {
  issuer: siteOrigin,
  token_endpoint: tokenAudience,
  revocation_endpoint: url(paths.revoke),
  protected_resources: [siteOrigin],
  grant_types_supported: [jwtBearerGrant, "refresh_token"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: [scope],
  agent_auth: {
    skill: url(paths.auth),
    identity_endpoint: url(paths.identity),
    register_uri: url(paths.register),
    identity_types_supported: ["anonymous"],
    anonymous: { credential_types_supported: ["access_token"] },
  },
};
const token = {
  type: "object",
  required: ["access_token", "token_type", "expires_in", "scope"],
  properties: {
    access_token: text, token_type: { const: "Bearer" },
    expires_in: { const: tokenLifetime }, scope: { const: scope },
  },
};

const openapi = {
  openapi: "3.1.0",
  info: { title: "Audacity Tools documentation", version },
  servers: [{ url: siteOrigin }],
  paths: {
    [paths.api]: {
      get: { operationId: "getDocumentationApi", responses: { 200: jsonResponse("Discovery links", jsonObject) } },
    },
    [paths.health]: {
      get: {
        operationId: "getHealth",
        responses: { 200: jsonResponse("Service reachable", { type: "object", properties: { status: { const: "ok" } } }) },
      },
    },
    [paths.register]: {
      post: {
        operationId: "registerDocumentationAgent",
        summary: "Issue a short-lived anonymous documentation token",
        requestBody: jsonBody({
          type: "object",
          required: ["method"],
          properties: { method: { const: "anonymous" } },
        }),
        responses: {
          200: jsonResponse("Documentation credential", token),
          400: { description: "Invalid request or method" },
          413: { description: "Request too large" },
          415: { description: "Expected application/json" },
          503: { description: "Registration unavailable" },
        },
      },
    },
    [paths.identity]: {
      post: {
        operationId: "registerAnonymousIdentity",
        requestBody: jsonBody({ type: "object", required: ["type"], properties: { type: { const: "anonymous" } } }),
        responses: {
          200: jsonResponse("Short-lived registration assertion", {
            type: "object",
            required: ["registration_id", "registration_type", "identity_assertion", "assertion_expires", "pre_claim_scopes"],
            properties: {
              registration_id: text, registration_type: { const: "anonymous" },
              identity_assertion: text, assertion_expires: { type: "string", format: "date-time" },
              pre_claim_scopes: { type: "array", items: { const: scope } },
            },
          }),
          400: { description: "Invalid request or unsupported identity type" },
          503: { description: "Registration unavailable" },
        },
      },
    },
    [paths.token]: {
      post: {
        operationId: "exchangeIdentityAssertion",
        requestBody: {
          required: true,
          content: { "application/x-www-form-urlencoded": { schema: {
            type: "object", required: ["grant_type", "assertion"],
            properties: { grant_type: { const: jwtBearerGrant }, assertion: text, scope: { const: scope } },
          } } },
        },
        responses: {
          200: jsonResponse("Documentation credential", token),
          400: { description: "Invalid grant, assertion, or scope" },
          503: { description: "Token exchange unavailable" },
        },
      },
    },
    [paths.guides]: {
      get: {
        operationId: "getGuides",
        security: [{ documentationToken: [] }],
        responses: {
          200: jsonResponse("English and Japanese guides", {
            type: "object",
            required: ["guides"],
            properties: { guides: { type: "array", items: guide } },
          }),
          401: { description: "Missing or invalid documentation credential" },
          503: { description: "Guides unavailable" },
        },
      },
    },
    [paths.revoke]: {
      post: {
        operationId: "revokeRefreshToken",
        description: "The anonymous documentation flow issues no refresh tokens. Access tokens expire on their own.",
        requestBody: {
          required: true,
          content: { "application/x-www-form-urlencoded": { schema: {
            type: "object", required: ["token"],
            properties: { token: text, token_type_hint: text },
          } } },
        },
        responses: {
          200: { description: "No refresh token remains active" },
          400: { description: "Missing token or unsupported token type" },
        },
      },
    },
    [paths.search]: {
      get: {
        operationId: "searchGuides",
        parameters: [{ name: "q", in: "query", required: true, schema: { type: "string", minLength: 1, maxLength: maxQueryLength } }],
        responses: {
          200: jsonResponse("Matching guide sections", text, "text/markdown"),
          400: { description: "Missing or invalid query" },
        },
      },
    },
    [paths.mcp]: {
      post: {
        operationId: "callMcp",
        description: "MCP Streamable HTTP. Send Accept: application/json, text/event-stream.",
        requestBody: jsonBody(rpcRequest),
        responses: {
          200: jsonResponse("MCP response", jsonObject),
          202: { description: "Notification accepted" },
        },
      },
    },
    [paths.a2a]: {
      post: {
        operationId: "sendA2aMessage",
        description: "A2A JSON-RPC SendMessage. The text parts of the message are used to search the guides.",
        parameters: [{ name: "A2A-Version", in: "header", required: true, schema: { const: "1.0" } }],
        requestBody: jsonBody(rpcRequest),
        responses: {
          200: jsonResponse("A2A response", jsonObject),
          400: { description: "Invalid JSON" },
        },
      },
    },
  },
  components: {
    securitySchemes: { documentationToken: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
  },
};

function apiEntry(path, title) {
  return {
    anchor: url(path),
    "service-desc": [{ href: url(paths.openapi), type: "application/json", title }],
    "service-doc": [{ href: url(paths.docs), type: "text/markdown" }],
  };
}

export async function writeAgentDiscovery(output) {
  const skill = await readFile("site/agent-skill.md", "utf8");
  const files = new Map([
    [paths.catalog, {
      linkset: [
        { ...apiEntry(paths.api, "Documentation API"), status: [{ href: url(paths.health) }] },
        apiEntry(paths.mcp, "Documentation MCP"),
        apiEntry(paths.a2a, "Documentation A2A"),
      ],
    }],
    [paths.openapi, openapi],
    [paths.resourceMetadata, protectedResource],
    [paths.issuerMetadata, issuerMetadata],
    [paths.poppy, {
      protocol_version: "1.0",
      organization: { name: "Audacity Tools", domain: new URL(siteOrigin).hostname },
      auth: { disabled: true },
      web: {},
    }],
    [paths.mcpCard, {
      $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
      name: mcpName,
      version,
      title: "Audacity Tools guides",
      description: "Search Audacity Tools installation, CLI, and local MCP guides.",
      remotes: [{ type: "streamable-http", url: url(paths.mcp) }],
    }],
    [paths.aiCatalog, {
      specVersion: "0.9",
      entries: [{ identifier: "urn:air:audacity-tools.asari194617.com:guides:mcp", type: mcpCardType, url: url(paths.mcpCard) }],
    }],
    [paths.a2aCard, {
      name: "Audacity Tools documentation agent",
      description: "Find relevant guide sections for installing and using Audacity Tools.",
      version,
      supportedInterfaces: [{ url: url(paths.a2a), protocolBinding: "JSONRPC", protocolVersion: "1.0" }],
      documentationUrl: url(paths.docs),
      capabilities: { streaming: false, pushNotifications: false },
      defaultInputModes: ["text/plain"],
      defaultOutputModes: ["text/plain"],
      skills: [{
        id: "search-guides",
        name: "Search Audacity Tools guides",
        description: "Find installation, CLI, and local MCP instructions.",
        tags: ["documentation", "audacity", "search"],
        examples: ["How do I install Audacity Tools?", "How do I batch export projects?"],
      }],
    }],
    [paths.skillIndex, {
      $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
      skills: [{
        name: "audacity-tools", type: "skill-md", description: skillDescription, url: url(paths.skill),
        digest: `sha256:${createHash("sha256").update(skill).digest("hex")}`,
      }],
    }],
    [paths.skill, skill],
    [paths.auth, await readFile("site/auth.md", "utf8")],
    [paths.docs, await readFile("site/agents.md", "utf8")],
  ]);
  await Promise.all([...files].map(async ([path, body]) => {
    const destination = output + path;
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, typeof body === "string" ? body : `${JSON.stringify(body, null, 2)}\n`);
  }));
}

export const agentDiscoveryHeaders = `${paths.catalog}
  Content-Type: application/linkset+json
  Link: ${rootLink}

${paths.mcpCard}
  Content-Type: ${mcpCardType}
  Access-Control-Allow-Origin: *
  Cache-Control: public, max-age=3600

${paths.aiCatalog}
  Content-Type: application/ai-catalog+json

${paths.resourceMetadata}
  Content-Type: application/json

${paths.issuerMetadata}
  Content-Type: application/json

${paths.auth}
  Content-Type: text/markdown; charset=utf-8
  Link: ${discoveryLinks}

${paths.docs}
  Content-Type: text/markdown; charset=utf-8

${paths.skill}
  Content-Type: text/markdown; charset=utf-8
`;
