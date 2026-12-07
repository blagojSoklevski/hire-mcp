import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { CULTURE_DIR } from "../paths.js";
import type { CultureDoc } from "../types.js";

const TITLE_FALLBACK: Record<string, string> = {
  about: "About the company",
  "tech-stack": "Tech stack",
  benefits: "Benefits & work style",
  "hiring-process": "Hiring process",
};

let cached: CultureDoc[] | null = null;

export function loadCultureDocs(force = false): CultureDoc[] {
  if (cached && !force) return cached;

  const files = readdirSync(CULTURE_DIR).filter((f) => f.endsWith(".md"));
  cached = files
    .map((file) => {
      const slug = file.replace(/\.md$/i, "");
      const body = readFileSync(path.join(CULTURE_DIR, file), "utf8").trim();
      const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
      return {
        slug,
        title: heading ?? TITLE_FALLBACK[slug] ?? slug,
        uri: `company://${slug}`,
        body,
      } satisfies CultureDoc;
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));

  return cached;
}

export function getCultureDoc(slug: string): CultureDoc | undefined {
  return loadCultureDocs().find((doc) => doc.slug === slug);
}
