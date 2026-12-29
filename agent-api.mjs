import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { base64url, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import {
  apiURL, assertionLifetime, jwtBearerGrant, maxQueryLength, mcpName,
  paths, scope, siteOrigin, tokenAudience, tokenLifetime, version,
} from "./agent-config.mjs";
import { guides, searchGuides } from "./guide-search.mjs";

const requestLimit = 8192;
const querySchema = z.string().trim().min(1).max(maxQueryLength);
const assertionType = "agent-registration+jwt";
const publicHeaders = {
  "Content-Type": "text/markdown; charset=utf-8",
  "Cache-Control": "public, max-age=300",
  "Accept-Query": "application/x-www-form-urlencoded",
  "X-Content-Type-Options": "nosniff",
};

function apiJSON(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

function methodNotAllowed(allow) {
  return apiJSON({ error: "method_not_allowed" }, 405, { Allow: allow });
}

async function readBody(request, mediaType) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== mediaType) {
    return { error: 415 };
  }
  if (!request.body) return { error: 400 };
  const reader = request.body.getReader();
  const bytes = new Uint8Array(requestLimit);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > requestLimit) {
        await reader.cancel();
        return { error: 413 };
      }
      bytes.set(value, size);
      size += value.length;
    }
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)) };
  } catch {
    return { error: 400 };
  } finally {
    reader.releaseLock();
  }
}

async function readJSON(request) {
  const { text, error } = await readBody(request, "application/json");
  if (error) return { error };
  try {
    return { body: JSON.parse(text) };
  } catch {
    return { error: 400 };
  }
}

function signingKey(env) {
  const value = env.AGENT_DOCS_TOKEN_KEY;
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value)) return;
  const key = base64url.decode(value);
  if (key.length === 32) return key;
}

async function registerAgent(request, env) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const { body, error } = await readJSON(request);
  if (error) return apiJSON({ error: "invalid_request" }, error);
  if (body?.method !== "anonymous") return apiJSON({ error: "unsupported_registration_method" }, 400);
  const key = signingKey(env);
  if (!key) return apiJSON({ error: "registration_unavailable" }, 503);
  return issueAccessToken(key, crypto.randomUUID());
}

async function issueAccessToken(key, subject) {
  const access_token = await new SignJWT({ scope })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(siteOrigin)
    .setAudience(siteOrigin)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(`${tokenLifetime}s`)
    .setJti(crypto.randomUUID())
    .sign(key);
  return apiJSON({ access_token, token_type: "Bearer", expires_in: tokenLifetime, scope });
}

async function issueIdentity(request, env) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const { body, error } = await readJSON(request);
  if (error) return apiJSON({ error: "invalid_request" }, error);
  if (body?.type !== "anonymous") return apiJSON({ error: "unsupported_registration_method" }, 400);
  const key = signingKey(env);
  if (!key) return apiJSON({ error: "registration_unavailable" }, 503);

  const registration_id = crypto.randomUUID();
  const expires = Math.floor(Date.now() / 1000) + assertionLifetime;
  const identity_assertion = await new SignJWT({ scope })
    .setProtectedHeader({ alg: "HS256", typ: assertionType })
    .setIssuer(siteOrigin)
    .setAudience(tokenAudience)
    .setSubject(registration_id)
    .setIssuedAt()
    .setExpirationTime(expires)
    .setJti(crypto.randomUUID())
    .sign(key);
  return apiJSON({
    registration_id, registration_type: "anonymous", identity_assertion,
    assertion_expires: new Date(expires * 1000).toISOString(), pre_claim_scopes: [scope],
  });
}

async function exchangeIdentity(request, env) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const { text, error } = await readBody(request, "application/x-www-form-urlencoded");
  if (error) return apiJSON({ error: "invalid_request" }, error);
  const params = new URLSearchParams(text);
  // The issuer has no Poppy sign-in and has never issued a refresh token.
  if (params.get("grant_type") === "refresh_token") return apiJSON({ error: "invalid_grant" }, 400);
  if (params.get("grant_type") !== jwtBearerGrant) return apiJSON({ error: "unsupported_grant_type" }, 400);
  const assertions = params.getAll("assertion");
  if (assertions.length !== 1 || !assertions[0] || assertions[0].length > 2048) {
    return apiJSON({ error: "invalid_request" }, 400);
  }
  const requestedScope = params.get("scope");
  if (requestedScope !== null && requestedScope !== scope) return apiJSON({ error: "invalid_scope" }, 400);
  const key = signingKey(env);
  if (!key) return apiJSON({ error: "temporarily_unavailable" }, 503);

  try {
    const { payload } = await jwtVerify(assertions[0], key, {
      algorithms: ["HS256"],
      issuer: siteOrigin,
      audience: tokenAudience,
      typ: assertionType,
      requiredClaims: ["exp", "iat", "jti", "sub"],
      maxTokenAge: assertionLifetime,
    });
    if (payload.scope === scope) return issueAccessToken(key, payload.sub);
  } catch {
    // Reject invalid or expired assertions without exposing verifier details.
  }
  return apiJSON({ error: "invalid_grant" }, 400);
}

async function isAccessToken(token, key) {
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      issuer: siteOrigin,
      // Tokens issued before the resource identifier changed expire normally.
      audience: [siteOrigin, apiURL],
      typ: "JWT",
      requiredClaims: ["exp", "iat", "jti"],
      maxTokenAge: tokenLifetime,
    });
    return payload.scope === scope;
  } catch {
    return false;
  }
}

async function revokeToken(request, env) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const { text, error } = await readBody(request, "application/x-www-form-urlencoded");
  if (error) return apiJSON({ error: "invalid_request" }, error);
  const params = new URLSearchParams(text);
  const tokens = params.getAll("token");
  if (tokens.length !== 1 || !tokens[0]) return apiJSON({ error: "invalid_request" }, 400);
  const key = signingKey(env);
  if (params.get("token_type_hint") === "access_token" || (key && await isAccessToken(tokens[0], key))) {
    return apiJSON({ error: "unsupported_token_type" }, 400);
  }
  return new Response(null, { headers: { "Cache-Control": "no-store" } });
}

async function readGuides(request, env) {
  if (request.method !== "GET") return methodNotAllowed("GET");
  const key = signingKey(env);
  if (!key) return apiJSON({ error: "guides_unavailable" }, 503);
  const token = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_.-]{1,2048})$/i)?.[1];
  if (token && await isAccessToken(token, key)) return apiJSON({ guides });
  return apiJSON({ error: "unauthorized" }, 401, {
    "WWW-Authenticate": `Bearer realm="audacity-tools-docs", scope="${scope}", resource_metadata="${siteOrigin}${paths.resourceMetadata}"`,
  });
}

async function handleMcp(request) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const origin = request.headers.get("Origin");
  if (origin !== null && origin !== siteOrigin) {
    return apiJSON({ error: "invalid_origin" }, 403);
  }

  const server = new McpServer({ name: mcpName, version });
  server.registerTool("search_guides", {
    title: "Search Audacity Tools guides",
    description: "Search the public installation and usage guides in English and Japanese.",
    inputSchema: { query: querySchema },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ query }) => ({ content: [{ type: "text", text: searchGuides(query) }] }));
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    maxRequestBodySize: requestLimit,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

function rpcError(id, code, message, status = 200) {
  return apiJSON({ jsonrpc: "2.0", id, error: { code, message } }, status);
}

const a2aMessage = z.object({
  messageId: z.string().min(1),
  contextId: z.string().min(1).optional(),
  role: z.literal("ROLE_USER"),
  parts: z.array(z.object({ text: z.string() })).min(1),
});

async function handleA2a(request) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const { body, error } = await readJSON(request);
  if (error) return rpcError(null, -32700, "Expected a small JSON-RPC request", error);
  const id = body?.id;
  if (body?.jsonrpc !== "2.0" || !["number", "string"].includes(typeof id) || typeof body.method !== "string") {
    return rpcError(null, -32600, "Invalid request");
  }
  if (request.headers.get("A2A-Version") !== "1.0") {
    return rpcError(id, -32009, "Use A2A-Version: 1.0");
  }
  if (body.method !== "SendMessage") {
    const taskMethods = ["GetTask", "ListTasks", "CancelTask"];
    if (taskMethods.includes(body.method)) return rpcError(id, -32004, "This agent returns messages without tasks");
    return rpcError(id, -32601, "Method not found");
  }
  const message = a2aMessage.safeParse(body.params?.message);
  const query = querySchema.safeParse(message.data?.parts.map(({ text }) => text).join(" "));
  if (!message.success || !query.success) {
    return rpcError(id, -32602, `Send a plain-text query of at most ${maxQueryLength} characters`);
  }

  return apiJSON({
    jsonrpc: "2.0",
    id,
    result: {
      message: {
        messageId: crypto.randomUUID(),
        contextId: message.data.contextId ?? crypto.randomUUID(),
        role: "ROLE_AGENT",
        parts: [{ text: searchGuides(query.data) }],
      },
    },
  });
}

export function handleAgentRoute(request, env, url) {
  switch (url.pathname) {
    case paths.mcp: return handleMcp(request);
    case paths.a2a: return handleA2a(request);
    case paths.register: return registerAgent(request, env);
    case paths.identity: return issueIdentity(request, env);
    case paths.token: return exchangeIdentity(request, env);
    case paths.revoke: return revokeToken(request, env);
    case paths.guides: return readGuides(request, env);
  }
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD");
  const head = request.method === "HEAD";
  switch (url.pathname) {
    case paths.search: {
      const query = querySchema.safeParse(url.searchParams.get("q"));
      if (!query.success) {
        return new Response(head ? null : `# Search results\n\nProvide a non-empty q query of at most ${maxQueryLength} characters.\n`, {
          status: 400,
          headers: { ...publicHeaders, "Cache-Control": "no-store" },
        });
      }
      return new Response(head ? null : searchGuides(query.data), { headers: publicHeaders });
    }
    case paths.health:
      return head ? new Response(null, { headers: { "Content-Type": "application/json" } }) : apiJSON({ status: "ok" });
    case paths.api:
      return head ? new Response(null, { headers: { "Content-Type": "application/json" } }) : apiJSON({
        documentation: new URL(paths.docs, siteOrigin).href,
        openapi: new URL(paths.openapi, siteOrigin).href,
        registration: new URL(paths.auth, siteOrigin).href,
      });
  }
}
