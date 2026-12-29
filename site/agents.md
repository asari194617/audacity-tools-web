# Audacity Tools agent interfaces

These interfaces provide access to the public Audacity Tools guides in English
and Japanese. Audio inspection, editing, and export run locally with the
[CLI or stdio MCP server](https://github.com/asari194617/audacity-tools/blob/main/docs/mcp-setup.md).

## Search and download the guides

- Search both languages with `GET /.well-known/search?q=install`. Results
  contain relevant guide sections in Markdown.
- Use [anonymous registration](/auth.md) to get a 15-minute read-only token,
  then send it as a Bearer credential to `GET /api/v1/guides` to retrieve both
  complete guides as JSON.
- Discover paths and request formats in the [OpenAPI document](/openapi.json).
  The [API catalog](/.well-known/api-catalog) lists all available transports.

## MCP

Connect a Streamable HTTP client to
`https://audacity-tools.asari194617.com/mcp` and call `search_guides` with a
`query` string. The [server card](/mcp/server-card) describes the connection.

## A2A

Find the JSON-RPC endpoint in the [agent card](/.well-known/agent-card.json).
Call `SendMessage` with the `A2A-Version: 1.0` header and a user message
containing a plain-text search query. The agent responds with a message
containing matching guide sections.

## Browser discovery

WebMCP-capable browsers can run the read-only `search_guides` tool from the
website. The [Poppy manifest](/.well-known/poppy.json) advertises signed-out
browsing. The DNS-AID index at `_index._agents.audacity-tools.asari194617.com`
points to the [AI catalog](/.well-known/ai-catalog.json).
