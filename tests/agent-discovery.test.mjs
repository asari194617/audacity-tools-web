import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { decodeJwt, SignJWT } from "jose";
import { jwtBearerGrant, mcpName, paths, scope, siteOrigin, tokenLifetime } from "../agent-config.mjs";
import worker from "../.cloudflare/output/v1/workers/default/bundle/worker.mjs";

const assets = new URL("../.cloudflare/output/v1/workers/default/assets/", import.meta.url);
const secret = randomBytes(32);
const env = { AGENT_DOCS_TOKEN_KEY: secret.toString("base64url") };
const asset = (path) => readFile(new URL(path.slice(1), assets), "utf8");
const jsonAsset = async (path) => JSON.parse(await asset(path));
const fetchRoute = (path, init) => worker.fetch(new Request(new URL(path, siteOrigin), init), env);
const post = (body, headers = {}) => ({
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
});

test("publishes a Linkset, a real API description, both agent cards, and a matching skill digest", async () => {
  const { linkset } = await jsonAsset(paths.catalog);
  assert.equal(linkset.length, 3);
  const { paths: documented } = await jsonAsset(paths.openapi);
  for (const { anchor, "service-desc": descriptions, "service-doc": docs } of linkset) {
    assert.ok(documented[new URL(anchor).pathname]);
    assert.equal(descriptions[0].href, siteOrigin + paths.openapi);
    assert.equal(docs[0].href, siteOrigin + paths.docs);
  }
  const { skills } = await jsonAsset(paths.skillIndex);
  assert.equal(skills[0].digest, `sha256:${createHash("sha256").update(await asset(paths.skill)).digest("hex")}`);
  assert.equal((await jsonAsset(paths.mcpCard)).remotes[0].url, siteOrigin + paths.mcp);
  assert.equal((await jsonAsset(paths.a2aCard)).supportedInterfaces[0].url, siteOrigin + paths.a2a);
  const headers = await asset("/_headers");
  assert.match(headers, /Content-Type: application\/linkset\+json/);
  assert.match(headers, /Link: <\/\.well-known\/api-catalog>; rel="api-catalog"/);
  assert.match((await fetchRoute("/", { headers: { Accept: "text/markdown" } })).headers.get("Link"), /rel="api-catalog"/);
});

test("anonymous registration issues a scoped token and the guides reject bad credentials", async () => {
  assert.equal((await fetchRoute(paths.guides)).status, 401);
  assert.equal((await fetchRoute(paths.register, post({ method: "email" }))).status, 400);
  assert.equal((await fetchRoute(paths.register, post({ method: "anonymous", padding: " ".repeat(9000) }))).status, 413);
  const registration = await fetchRoute(paths.register, post({ method: "anonymous" }));
  assert.equal(registration.status, 200);
  assert.equal(registration.headers.get("Cache-Control"), "no-store");
  const token = await registration.json();
  assert.equal(token.expires_in, tokenLifetime);
  assert.equal(token.scope, scope);
  const authorized = (credential) => fetchRoute(paths.guides, { headers: { Authorization: `Bearer ${credential}` } });
  const response = await authorized(token.access_token);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).guides.map(({ language }) => language), ["en", "ja"]);
  const tokenForAudience = (audience) => new SignJWT({ scope }).setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(siteOrigin).setAudience(audience)
    .setIssuedAt().setExpirationTime("1m").setJti("test").sign(secret);
  assert.equal((await authorized(await tokenForAudience(siteOrigin + paths.api))).status, 200);
  assert.equal((await authorized(await tokenForAudience(siteOrigin + "/other"))).status, 401);
});

test("Auth.md metadata leads to an assertion exchange for a guide token", async () => {
  const resource = await jsonAsset(paths.resourceMetadata);
  assert.equal(resource.resource, siteOrigin);
  const issuer = await jsonAsset(paths.issuerMetadata);
  assert.deepEqual(resource.authorization_servers, [issuer.issuer]);
  const identity = await fetchRoute(new URL(issuer.agent_auth.identity_endpoint).pathname, post({ type: "anonymous" }));
  const { identity_assertion } = await identity.json();
  assert.equal(identity.status, 200);
  const exchange = (assertion) => fetchRoute(new URL(issuer.token_endpoint).pathname, {
    method: "POST",
    body: new URLSearchParams({ grant_type: jwtBearerGrant, assertion }),
  });
  const resourceRequest = (token) => fetchRoute(paths.guides, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal((await resourceRequest(identity_assertion)).status, 401);
  const response = await exchange(identity_assertion);
  assert.equal(response.status, 200);
  const { access_token } = await response.json();
  assert.equal(decodeJwt(access_token).aud, resource.resource);
  assert.equal((await resourceRequest(access_token)).status, 200);
  assert.equal((await exchange(access_token)).status, 400);
});

test("Poppy discovery advertises signed-out browsing and preserves anonymous guide access", async () => {
  const manifest = await jsonAsset(paths.poppy);
  assert.deepEqual(manifest, {
    protocol_version: "1.0",
    organization: { name: "Audacity Tools", domain: new URL(siteOrigin).hostname },
    auth: { disabled: true },
    web: {},
  });
  const issuer = await jsonAsset(paths.issuerMetadata);
  assert.deepEqual(issuer.protected_resources, [siteOrigin]);
  assert.equal(issuer.revocation_endpoint, siteOrigin + paths.revoke);
  const form = (body) => ({ method: "POST", body: new URLSearchParams(body) });
  const refresh = await fetchRoute(paths.token, form({ grant_type: "refresh_token", refresh_token: "unknown" }));
  assert.equal(refresh.status, 400);
  assert.equal((await refresh.json()).error, "invalid_grant");
  assert.equal((await fetchRoute(paths.revoke, form({ token: "unknown", token_type_hint: "refresh_token" }))).status, 200);
  const registration = await fetchRoute(paths.register, post({ method: "anonymous" }));
  const { access_token } = await registration.json();
  const revoke = await fetchRoute(paths.revoke, form({ token: access_token }));
  assert.equal(revoke.status, 400);
  assert.equal((await revoke.json()).error, "unsupported_token_type");
});

for (const browserAPI of ["toolManager", "modelContext"]) {
  test(`the built page registers a working guide search via ${browserAPI}`, async () => {
    const html = await asset("/index.html");
    const script = html.match(/<script>([\s\S]+?)<\/script>/)?.[1];
    assert.ok(script);
    let tool;
    const registry = { registerTool(value) { tool = value; } };
    const browser = { addEventListener() {} };
    const document = { querySelector: () => ({ getAttribute: () => "setup" }), getElementById() {} };
    if (browserAPI === "toolManager") browser.toolManager = registry;
    else document.modelContext = registry;
    await runInNewContext(script, {
      AbortController, URLSearchParams, window: browser, document, navigator: {},
      fetch: async (path, options) => {
        assert.equal(path, "/.well-known/search?q=Homebrew");
        assert.equal(options.credentials, "omit");
        return fetchRoute(path);
      },
    });
    assert.equal(tool?.name, "search_guides");
    const result = await tool.execute({ query: " Homebrew " });
    assert.match((result.structuredContent ?? result).markdown, /Homebrew/);
  });
}

test("Search for Agents and A2A return relevant text from the guides", async () => {
  const search = await fetchRoute(paths.search + "?q=install");
  assert.equal(search.status, 200);
  assert.match(await search.text(), /^# Search results[\s\S]*Homebrew/);
  assert.equal((await fetchRoute(paths.search)).status, 400);
  const body = {
    jsonrpc: "2.0", id: 1, method: "SendMessage",
    params: { message: { messageId: "test", role: "ROLE_USER", parts: [{ text: "install" }] } },
  };
  const a2a = await fetchRoute(paths.a2a, post(body, { "A2A-Version": "1.0" }));
  const { result } = await a2a.json();
  assert.equal(result.message.role, "ROLE_AGENT");
  assert.match(result.message.parts[0].text, /Homebrew/);
});

test("an MCP client can connect, discover tools, and run a documentation search", async () => {
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(paths.mcp, siteOrigin), {
    fetch: (input, init) => worker.fetch(new Request(input, init), env),
  });
  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion().name, mcpName);
    assert.deepEqual((await client.listTools()).tools.map(({ name }) => name), ["search_guides"]);
    const result = await client.callTool({ name: "search_guides", arguments: { query: "install" } });
    assert.match(result.content[0].text, /Homebrew/);
  } finally {
    await client.close();
  }
});
