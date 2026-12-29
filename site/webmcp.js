(async () => {
  const manager = window.toolManager;
  const modelContext = document.modelContext;
  if (!manager?.registerTool && !modelContext?.registerTool) return;

  const lifetime = new AbortController();
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) lifetime.abort();
  });

  const name = "search_guides";
  const title = "Search Audacity Tools guides";
  const description = "Find relevant sections of the public installation and usage guides in English and Japanese.";
  const inputSchema = {
    type: "object", required: ["query"],
    properties: { query: { type: "string", minLength: 1, maxLength: 240 } },
  };
  const outputSchema = {
    type: "object", required: ["markdown"], properties: { markdown: { type: "string" } },
  };
  const execute = async (input, options) => {
    const query = typeof input?.query === "string" ? input.query.trim() : "";
    if (!query || query.length > 240) throw new Error("Provide a search query of 1 to 240 characters.");
    const response = await fetch(`/.well-known/search?${new URLSearchParams({ q: query })}`, {
      headers: { Accept: "text/markdown" },
      credentials: "omit",
      signal: options?.signal ?? lifetime.signal,
    });
    if (!response.ok) throw new Error(`Guide search returned HTTP ${response.status}.`);
    return { markdown: await response.text() };
  };

  const options = { signal: lifetime.signal };
  try {
    if (manager?.registerTool) {
      await manager.registerTool({
        name, execute,
        naturalLanguageProperties: {
          title, description, inputSchema, outputSchema,
          annotations: { effectHint: "none", outputTrustHint: "untrusted" },
        },
      }, options);
    } else {
      await modelContext.registerTool({
        name, title, description, inputSchema, outputSchema,
        annotations: { readOnlyHint: true },
        async execute(input) {
          const result = await execute(input);
          return { content: [{ type: "text", text: result.markdown }], structuredContent: result };
        },
      }, options);
    }
  } catch (error) {
    if (!lifetime.signal.aborted) console.warn("Could not register the guide search tool.", error);
  }
})();
