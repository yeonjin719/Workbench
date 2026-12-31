import { locales } from "./product";
const domain =
  process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
function origin(value) {
  const url = new URL(value.includes("://") ? value : "https://" + value);
  if (
    url.protocol !== "https:" ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw Error("SITE_URL must be an HTTPS origin without a path");
  return url.origin;
}
export const site = domain ? origin(domain) : null;
export const indexable =
  Boolean(site) &&
  (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production");
export const languages = site
  ? { en: site + "/", ko: site + "/ko/", "x-default": site + "/" }
  : undefined;
export function metadataFor(lang) {
  const { title, description, og, image } = locales[lang];
  const url = languages?.[lang];
  const images = site
    ? [
        {
          url: site + "/screens/git.png",
          width: 2220,
          height: 1410,
          alt: image,
        },
      ]
    : undefined;
  return {
    title,
    description,
    applicationName: "Workbench",
    icons: { icon: "/icon.svg" },
    robots: indexable
      ? {
          index: true,
          follow: true,
          "max-image-preview": "large",
          "max-snippet": -1,
        }
      : { index: false, follow: true },
    alternates: site ? { canonical: url, languages } : undefined,
    openGraph: {
      type: "website",
      siteName: "Workbench",
      title,
      description,
      url,
      locale: og,
      alternateLocale: lang === "en" ? "ko_KR" : "en_US",
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
