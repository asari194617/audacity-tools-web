import { contentSignal, pages } from "./markdown.mjs";
import { handleAgentRoute } from "./agent-api.mjs";
import { agentRoutes, discoveryLinks, searchFrontMatter } from "./agent-config.mjs";

function acceptsMarkdown(accept) {
  const quality = new Map();
  for (const entry of accept.split(",")) {
    const [type, ...parameters] = entry.trim().toLowerCase().split(";");
    const weight = parameters.map((parameter) => parameter.trim()).find((parameter) => parameter.startsWith("q="));
    const value = weight ? Number(weight.slice(2)) : 1;
    if (value >= 0 && value <= 1) {
      quality.set(type.trim(), value);
    }
  }
  const markdown = quality.get("text/markdown") ?? 0;
  const html = quality.get("text/html") ?? quality.get("text/*") ?? quality.get("*/*") ?? 0;
  return markdown > 0 && markdown >= html;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === "/404" || pathname === "/404.html") {
      return new Response(null, { status: 302, headers: { Location: "/not-found" } });
    }
    if (agentRoutes.includes(pathname)) return handleAgentRoute(request, url);
    if ((request.method === "GET" || request.method === "HEAD") &&
        Object.hasOwn(pages, pathname) && acceptsMarkdown(request.headers.get("Accept") ?? "")) {
      return new Response(request.method === "HEAD" ? null : searchFrontMatter + pages[pathname], {
        headers: {
          "Cache-Control": "public, max-age=0, must-revalidate",
          "Content-Signal": contentSignal,
          "Content-Type": "text/markdown; charset=utf-8",
          "Link": discoveryLinks,
          "Strict-Transport-Security": "max-age=31536000",
          "Vary": "Accept",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) return asset;

    const pageRequest = new Request(new URL("/404", url), {
      method: request.method === "HEAD" ? "HEAD" : "GET",
    });
    const page = await env.ASSETS.fetch(pageRequest);
    return page.ok ? new Response(page.body, { status: 404, headers: page.headers }) : asset;
  },
};
