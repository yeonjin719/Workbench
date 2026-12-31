import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { repo, zip, version, locales } from "./app/product.js";
const read = (file) => readFileSync("out/" + file, "utf8");
const map = read("sitemap.xml"),
  robots = read("robots.txt");
const origin =
  process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site =
  origin &&
  new URL(origin.includes("://") ? origin : "https://" + origin).origin;
const publish =
  site && (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production");
assert.match(robots, /User-Agent: \*\s+Allow: \//i);
assert.equal((map.match(/<loc>/g) || []).length, publish ? 2 : 0);
if (publish) assert.ok(robots.includes("Sitemap: " + site + "/sitemap.xml"));
for (const [lang, { path, title, description }] of Object.entries(locales)) {
  const html = read(path.slice(1) + "index.html");
  const graph = JSON.parse(
    html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1],
  )["@graph"];
  const app = graph.find((x) => x["@type"] === "SoftwareApplication");
  assert.equal(app.softwareVersion, version);
  assert.equal(app.downloadUrl, zip);
  assert.equal(app.sameAs, repo);
  assert.equal(app.inLanguage, "ko");
  const page = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
  for (const tag of [
    '<html lang="' + lang + '">',
    "<title>" + title + "</title>",
    description,
    'href="' + zip + '"',
    'href="' + (lang === "ko" ? "/" : "/ko/") + '"',
    "<details",
    'id="faq"',
  ])
    assert.ok(page.replaceAll("&amp;", "&").includes(tag), tag);
  assert.equal(page.match(/<h1\b/g)?.length, 1);
  if (site) {
    const url = site + path;
    assert.ok(page.includes('rel="canonical" href="' + url + '"'));
    assert.ok(page.includes('property="og:url" content="' + url + '"'));
    assert.ok(
      page.includes(
        'property="og:image" content="' + site + '/screens/git.png"',
      ),
    );
    for (const [code, route] of [
      ["en", "/"],
      ["ko", "/ko/"],
      ["x-default", "/"],
    ]) {
      const pair = 'hreflang="' + code + '" href="' + site + route + '"';
      assert.ok(page.toLowerCase().includes(pair));
      if (publish) assert.equal(map.split(pair).length, 3);
    }
    if (publish) assert.ok(map.includes("<loc>" + url + "</loc>"));
  } else assert.ok(!page.includes('rel="canonical"'));
  assert.ok(
    page.includes(
      'name="robots" content="' + (publish ? "index," : "noindex,"),
    ),
  );
}
assert.match(read("workbench/index.html"), /name="robots" content="noindex/);
console.log(
  "SEO checks passed for both languages",
  publish ? site : "(non-indexable preview)",
);
