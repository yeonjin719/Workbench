import { languages, indexable } from "./site";
export const dynamic = "force-static";
export default function sitemap() {
  return indexable
    ? ["en", "ko"].map((lang) => ({
        url: languages[lang],
        alternates: { languages },
      }))
    : [];
}
