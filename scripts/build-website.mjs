import { createHash } from "node:crypto";
import { copyFile, glob, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { basename, posix } from "node:path";
import {
  cleanBuildOutputDir,
  getWorkerBundleDir,
  writeAssets,
  writeRootConfig,
  writeWorkerConfig,
} from "@cloudflare/build-output-utils";
import { loadAndParseConfig } from "@cloudflare/config";
import { build } from "esbuild";
import TurndownService from "turndown";
import { agentRoutes, discoveryLinks, searchDiscovery, siteOrigin } from "../agent-config.mjs";
import { agentDiscoveryHeaders, writeAgentDiscovery } from "./agent-discovery.mjs";

const [sourceStyles, copyScript, webMCP, robots] = await Promise.all([
  readFile("site/styles.css", "utf8"),
  readFile("site/copy.js", "utf8"),
  readFile("site/webmcp.js", "utf8"),
  readFile("site/robots.txt", "utf8"),
]);
const contentSignal = robots.match(/^Content-Signal:[ \t]*(.+)$/im)?.[1].trim();
if (!contentSignal) {
  throw new Error("Missing Content-Signal in site/robots.txt");
}

await mkdir(".cloudflare", { recursive: true });
const output = await mkdtemp(".cloudflare/site-");
await mkdir(`${output}/fonts`);
await copyFile("site/favicon.png", `${output}/favicon.png`);
await copyFile("site/_redirects", `${output}/_redirects`);
await writeFile(`${output}/robots.txt`, robots);

let styles = sourceStyles;
const fontPaths = new Map();
for (const [name, license] of [["open-sans-latin", "open-sans"], ["noto-sans-jp", "noto-sans-jp"]]) {
  const path = `/fonts/${name}.woff2`;
  const font = await readFile(`site${path}`);
  const fingerprint = createHash("sha256").update(font).digest("hex").slice(0, 12);
  const versionedPath = `/fonts/${name}.${fingerprint}.woff2`;
  fontPaths.set(path, versionedPath);
  styles = styles.replaceAll(path, versionedPath);
  await writeFile(`${output}${versionedPath}`, font);
  await copyFile(`site/fonts/${license}-OFL.txt`, `${output}/fonts/${license}-OFL.txt`);
}

const inlineStyles = `\n${styles.replaceAll("\r\n", "\n").trim()}\n`;
const inlineScript = `\n${[copyScript, webMCP].map((script) => script.replaceAll("\r\n", "\n").trim()).join("\n")}\n`;
const canonicalUrls = new Set();
const markdownPages = new Map();
const turndown = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced" });
turndown.remove(["head", "title", "script", "style", "button"]);

const pages = await Array.fromAsync(glob("**/*.html", { cwd: "site" }));
for (const page of pages.sort()) {
  const source = await readFile(`site/${page}`, "utf8");
  const directory = posix.dirname(page);
  const assetPrefix = `${posix.relative(directory, ".") || "."}/`;
  const stylesheet = `<link rel="stylesheet" href="${assetPrefix}styles.css">`;
  if (!source.includes(stylesheet)) {
    throw new Error(`Missing stylesheet in site/${page}`);
  }
  const styledSource = source.replace(stylesheet, () => `<style>${inlineStyles}</style>`);
  if (page === "404.html") {
    await writeFile(`${output}/${page}`, styledSource);
    continue;
  }

  const href = source.match(/<link rel="canonical" href="([^"]+)"\s*\/?>/i)?.[1];
  const canonical = href && URL.parse(href);
  if (canonical?.origin !== siteOrigin) {
    throw new Error(`Missing or invalid canonical URL in site/${page}`);
  }
  canonicalUrls.add(canonical.href);

  const route = `/${page.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "")}`;
  if (canonical.pathname === route) {
    markdownPages.set(route, `${turndown.turndown(source).trim()}\n`);
  }
  const script = `<script src="${assetPrefix}copy.js"></script>`;
  if (!source.includes(script)) {
    throw new Error(`Missing copy script in site/${page}`);
  }
  let html = styledSource
    .replace(script, () => `<script>${inlineScript}</script>`)
    .replace("</head>", `${Object.entries(searchDiscovery)
      .map(([name, value]) => `  <meta name="agent:${name}" content="${value}">`).join("\n")}\n</head>`);
  for (const [path, versionedPath] of fontPaths) {
    html = html.replaceAll(path, versionedPath);
  }
  await mkdir(`${output}/${directory}`, { recursive: true });
  await writeFile(`${output}/${page}`, html);
}

const sitemapEntries = [...canonicalUrls].sort().map((url) => {
  const escaped = url.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
  return `  <url><loc>${escaped}</loc></url>`;
});
await writeFile(`${output}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries.join("\n")}
</urlset>
`);

function cspHash(content) {
  return `'sha256-${createHash("sha256").update(content).digest("base64")}'`;
}

const policy = [
  "default-src 'none'",
  `script-src ${cspHash(inlineScript)} https://static.cloudflareinsights.com/beacon.min.js https://static.cloudflareinsights.com/beacon.min.js/`,
  `style-src ${cspHash(inlineStyles)}`,
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
];

const pageHeaders = [...markdownPages.keys()].map((path) => `${path}
  Content-Signal: ${contentSignal}
  Link: ${discoveryLinks}
  Vary: Accept
`).join("\n");

await writeFile(`${output}/_headers`, `/*
  Content-Security-Policy: ${policy.join("; ")}
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY

${pageHeaders}
${agentDiscoveryHeaders}
/fonts/*.woff2
  Cache-Control: public, max-age=31536000, immutable
`);

const root = process.cwd();
const buildContext = { isPreview: false };
const { config } = await loadAndParseConfig("cloudflare.config.ts", buildContext);
const worker = config.worker;
worker.assets = { ...worker.assets, runWorkerFirst: [...markdownPages.keys(), ...agentRoutes] };
const mainModule = basename(worker.entrypoint);
await cleanBuildOutputDir(root);
const bundle = getWorkerBundleDir(root);
await mkdir(bundle, { recursive: true });
await Promise.all([
  build({
    entryPoints: [worker.entrypoint],
    outfile: `${bundle}/${mainModule}`,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2023",
    external: ["./markdown.mjs"],
    minify: true,
  }),
  writeFile(`${bundle}/markdown.mjs`, `export const pages = ${JSON.stringify(Object.fromEntries(markdownPages))};\nexport const contentSignal = ${JSON.stringify(contentSignal)};\n`),
  writeAgentDiscovery(output).then(() => writeAssets({ root, sourceDirectory: output })),
  writeWorkerConfig({
    root,
    config: worker,
    manifest: {
      type: "complete",
      mainModule,
      modules: { [mainModule]: { type: "esm" }, "markdown.mjs": { type: "esm" } },
    },
  }),
  writeRootConfig({ root, settings: config.settings, buildContext }),
]);

console.log(`./${output}`);
