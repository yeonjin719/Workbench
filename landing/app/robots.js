import { site, indexable } from "./site";
export const dynamic = "force-static";
export default function robots() {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: indexable ? site + "/sitemap.xml" : undefined,
  };
}
