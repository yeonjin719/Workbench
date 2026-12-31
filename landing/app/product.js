export const repo = "https://github.com/yeonjin719/Workbench";
export const version = "1.0.0";
export const release = repo + "/releases/tag/v" + version;
export const zip =
  repo +
  "/releases/download/v" +
  version +
  "/Workbench-v" +
  version +
  "-macOS-arm64.zip";
export const locales = {
  en: {
    title: "Workbench for macOS — Git Worktrees & Code Review",
    description:
      "Review AI coding tasks across Git worktrees on an Apple Silicon Mac. Compare edits since your last review, reply to GitHub pull requests and run CLI tools.",
    path: "/",
    og: "en_US",
    image:
      "Workbench showing Git worktrees, a side-by-side diff and a terminal",
  },
  ko: {
    title: "Workbench | macOS용 Git 워크트리 관리와 코드 리뷰",
    description:
      "Apple Silicon Mac에서 여러 AI 코딩 작업을 병행하세요. 작업별 Git 워크트리 관리, 마지막 검토 이후 변경 비교, GitHub PR 답글과 터미널 실행을 한 화면에서 지원합니다.",
    path: "/ko/",
    og: "ko_KR",
    image:
      "Git 워크트리 목록, 좌우 코드 비교와 터미널을 함께 보여주는 Workbench 화면",
  },
};
