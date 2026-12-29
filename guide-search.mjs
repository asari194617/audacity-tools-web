import { siteOrigin } from "./agent-config.mjs";
import { pages } from "./markdown.mjs";

const guideNames = {
  "/": "Audacity Tools",
  "/ja/": "Audacity Tools 日本語ガイド",
};

export const guides = Object.entries(pages).map(([path, markdown]) => ({
  url: new URL(path, siteOrigin).href,
  title: guideNames[path] ?? path,
  language: path.startsWith("/ja/") ? "ja" : "en",
  markdown,
}));

const sections = guides.flatMap((guide) => guide.markdown
  .split(/(?=^#{1,3} )/m)
  .map((block) => {
    const [first, ...rest] = block.trim().split("\n");
    const heading = first.match(/^#{1,3} (.+)$/)?.[1];
    return {
      heading: heading ?? guide.title,
      text: (heading ? rest.join("\n") : block).trim(),
      url: guide.url,
    };
  })
  .filter(({ text }) => text));

const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
const stopWords = new Set(["a", "an", "the", "what", "how", "can", "do", "i", "to", "is", "use", "for", "and"]);
export function searchGuides(query) {
  const phrase = query.normalize("NFKC").toLowerCase().trim();
  const terms = [...new Set([...segmenter.segment(phrase)]
    .filter(({ segment, isWordLike }) => isWordLike && !stopWords.has(segment))
    .map(({ segment }) => segment))];

  const matches = sections.map(({ heading, text, url }) => {
    const title = heading.normalize("NFKC").toLowerCase();
    const body = text.normalize("NFKC").toLowerCase();
    const score = terms.reduce((sum, term) => sum +
      (title.includes(term) ? 3 : Number(body.includes(term))), 0);
    return { heading, text, url, score };
  }).filter(({ score }) => score > 0)
    .sort((first, second) => second.score - first.score)
    .slice(0, 4);

  return [
    "# Search results",
    ...(matches.length > 0
      ? matches.map(({ heading, text, url }) => `## ${heading}\n\nSource: ${url}\n\n${text}`)
      : [`No matching guide sections. Browse [English](${siteOrigin}/) or [日本語](${siteOrigin}/ja/).`]),
  ].join("\n\n") + "\n";
}
