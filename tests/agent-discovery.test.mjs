import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mcpName, paths, siteOrigin } from "../agent-config.mjs";
import worker from "../.cloudflare/output/v1/workers/default/bundle/worker.mjs";

const assets = new URL("../.cloudflare/output/v1/workers/default/assets/", import.meta.url);
const asset = (path) => readFile(new URL(path.slice(1), assets), "utf8");
const jsonAsset = async (path) => JSON.parse(await asset(path));
const env = {
  ASSETS: {
    async fetch(request) {
      try {
        return new Response(await asset(new URL(request.url).pathname));
      } catch (error) {
        if (error.code === "ENOENT") return new Response(null, { status: 404 });
        throw error;
      }
    },
  },
};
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

test("serves the published guides without a credential", async () => {
  const response = await fetchRoute(paths.guides);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).guides.map(({ language }) => language), ["en", "ja"]);
  assert.equal((await fetchRoute(paths.guides, { method: "POST" })).status, 405);
});

test("removes anonymous authentication and publishes the signed-out Poppy manifest", async () => {
  assert.deepEqual(await jsonAsset(paths.poppy), {
    protocol_version: "1.0",
    organization: { name: "Audacity Tools", domain: new URL(siteOrigin).hostname },
    web: {},
  });
  for (const path of [
    "/auth.md",
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-authorization-server",
    "/agent/identity",
    "/api/v1/agent-registration",
    "/oauth2/token",
    "/oauth2/revoke",
  ]) {
    assert.equal((await fetchRoute(path)).status, 404);
  }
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
