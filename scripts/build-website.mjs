import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";

const [sourceStyles, sourceScript] = await Promise.all([
  readFile("site/styles.css", "utf8"),
  readFile("site/copy.js", "utf8"),
]);

await mkdir(".cloudflare", { recursive: true });
const output = await mkdtemp(".cloudflare/site-");
await Promise.all([mkdir(`${output}/ja`), mkdir(`${output}/fonts`)]);
await copyFile("site/favicon.png", `${output}/favicon.png`);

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
const inlineScript = `\n${sourceScript.replaceAll("\r\n", "\n").trim()}\n`;
for (const [page, assetPrefix] of [["index.html", "./"], ["ja/index.html", "../"]]) {
  const source = await readFile(`site/${page}`, "utf8");
  const stylesheet = `<link rel="stylesheet" href="${assetPrefix}styles.css">`;
  const script = `<script src="${assetPrefix}copy.js"></script>`;
  if (!source.includes(stylesheet) || !source.includes(script)) {
    throw new Error(`Missing stylesheet or copy script in site/${page}`);
  }
  let html = source
    .replace(stylesheet, () => `<style>${inlineStyles}</style>`)
    .replace(script, () => `<script>${inlineScript}</script>`);
  for (const [path, versionedPath] of fontPaths) {
    html = html.replaceAll(path, versionedPath);
  }
  await writeFile(`${output}/${page}`, html);
}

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

await writeFile(`${output}/_headers`, `/*
  Content-Security-Policy: ${policy.join("; ")}
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY

/fonts/*.woff2
  Cache-Control: public, max-age=31536000, immutable
`);

console.log(`./${output}`);
