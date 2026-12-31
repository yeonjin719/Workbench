import "@fontsource-variable/geist";
import "@fontsource/geist-mono/400.css";
import "./style.css";
import { site, languages } from "./site";
import { repo, zip, release, version, locales } from "./product";
export default function SiteLayout({ lang, children }) {
  const { description, title } = locales[lang];
  const appId = (site || repo) + "/#software";
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        url: languages?.[lang],
        name: title,
        description,
        inLanguage: lang,
        mainEntity: { "@id": appId },
      },
      {
        "@type": "SoftwareApplication",
        "@id": appId,
        name: "Workbench",
        url: site ? site + "/" : repo,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "macOS",
        processorRequirements: "Apple Silicon (arm64)",
        inLanguage: "ko",
        description,
        softwareVersion: version,
        downloadUrl: zip,
        releaseNotes: release,
        sameAs: repo,
        screenshot: site
          ? [site + "/screens/git.png", site + "/screens/review.png"]
          : undefined,
        featureList:
          lang === "ko"
            ? [
                "작업별 Git 워크트리 관리",
                "마지막 검토 이후 변경 비교",
                "GitHub PR 리뷰",
                "내장 터미널",
              ]
            : [
                "Git worktrees grouped by task",
                "Compare changes since last review",
                "GitHub pull request reviews",
                "Integrated terminal",
              ],
      },
    ],
  };
  return (
    <html lang={lang}>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(data).replace(/</g, "\\u003c"),
          }}
        />
        {children}
      </body>
    </html>
  );
}
