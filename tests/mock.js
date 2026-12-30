export const getCurrentWindow = () => ({ onCloseRequested: async () => {} });
export const listen = async () => {};
const msg = {
  url: "https://github.com/example",
  author: { login: "reviewer" },
  body: "**댓글**",
  createdAt: "2026-12-29T15:05:00Z",
  diffHunk: "@@\n-old\n+new",
};
const review = {
  ...msg,
  state: "APPROVED",
  submittedAt: "2026-12-29T16:07:00Z",
};
export const invoke = async (cmd, args = {}) => {
  const { a } = args;
  if (cmd === "memory_pressure") return window.pressure || 1;
  if (cmd === "processes")
    return {
      pressure: window.pressure || 1,
      list: [{ id: 1, pid: "42", name: "node", rss: "4096", port: "*:3010" }],
    };
  if (cmd === "start") (window.starts ??= []).push(args.job);
  if (cmd === "input" && args.text === "\x03")
    (window.stopped ??= []).push(args.id);
  if (a?.action === "status" && a.dir === "r" && window.hold)
    await new Promise((resolve) => (window.resume = resolve));
  if (cmd !== "request") return;
  const testPR = {
    id: "test",
    title: "Test PR",
    repository: { nameWithOwner: "outside/demo" },
    updatedAt: "2026-12-29",
    url: msg.url,
    headRefName: "feature",
    baseRefName: "develop",
    number: 7,
    reviewDecision: "APPROVED",
    latestReviews: { nodes: [] },
    body: "## Hello",
    reviewThreads: { totalCount: 0 },
    reviews: { nodes: [] },
    comments: { nodes: [] },
  };
  if (["pushDevelop", "mergeDevelop"].includes(a.action)) {
    window.developAction = a;
    return "모의 실행";
  }
  if (a.action === "reply") {
    window.reply = a;
    return { ...msg, body: a.text, createdAt: "2026-12-30T09:42:00Z" };
  }
  if (a.action === "restore") {
    window.restore = { dir: a.dir, ...JSON.parse(a.plan) };
    return "모의 복원";
  }
  if (a.action === "finder") window.revealed = a.dir;
  if (a.action === "removeWorktree") window.removed = a.dir;
  if (a.action === "copyPR") window.copied = a.url;
  return {
    mine: { issueCount: 1, nodes: [testPR], pageInfo: { hasNextPage: false } },
    prDetail: testPR,
    scan: [
      {
        dir: "t",
        title: "업무",
        repos: [
          { dir: "r", name: "Astro" },
          { dir: "r2", name: "Next" },
        ].filter((repo) => repo.dir !== window.removed),
      },
    ],
    range: {
      start: "abc",
      end: "123456789",
      base: a.prBase || a.base,
      files:
        ":100644 100644 abc " +
        (window.updated ? "c" : "b").repeat(40) +
        " M\0src/committed.ts\0",
    },
    status: {
      head: "ab12345678",
      branch: "feature",
      sync: "",
      changes: window.clean
        ? []
        : window.restoreFixture
          ? [
              { file: "src/staged.ts", kind: "staged", code: "M", stamp: "m" },
              { file: "src/work.ts", kind: "work", code: "D", stamp: "d" },
              { file: "src/new.ts", kind: "work", code: "?", stamp: "n" },
            ]
          : ["src/shared.ts", "src/" + a.dir + ".ts"].map((file) => ({
              file,
              code: "M",
              kind: "work",
              stamp: window.stamp || "v1",
            })),
    },
    branches: "main",
    blob: a.base === "123456789" ? "new" : "old",
    previewRemove: {
      dir: a.dir,
      branch: "fix/session-expired",
      head: "abcdef123456",
      ignored: [".astro/", "node_modules/"],
    },
    previewDevelop: {
      target: "/Users/demo/Documents/Workbench/ExampleWeb",
      source: "abcdefghi",
      upstream: "123456789",
      local: "123456789",
      branch: "feature",
      details: {
        incoming: [
          "1234567 feat: 화면별 목록 조회 API 분리",
          "7654321 fix: 목록 캐시 갱신",
        ],
        existing: [],
        mergeCommit: true,
        changes: "12\t3\tsrc/list.ts\0",
        outgoing: "",
      },
    },
    previewDevelopPush: {
      target: "r",
      local: "abcdefghi",
      upstream: "123456789",
      branch: "develop",
      details: {
        incoming: [],
        existing: ["abcdefg Merge feature"],
        mergeCommit: false,
        changes: "",
        outgoing: "12\t3\tsrc/list.ts\0",
      },
    },
    files: "style.css\0src/test.tsx\0",
    read:
      a.file === "style.css"
        ? ".x {color:#123456; background:rgba(2, 4, 6, 0.3);border-color:hsl(120, 40%, 60%)}"
        : window.stamp === "v2"
          ? "revised code"
          : "# 업무",
    prStatus: {
      pr: {
        ...testPR,
        state: "OPEN",
        isDraft: a.dir === "r2",
        unresolvedCount: a.dir === "r2" ? 0 : 1,
        reviewDecision: a.dir === "r2" ? "REVIEW_REQUIRED" : "APPROVED",
      },
    },
    pr: {
      pr: {
        state: "OPEN",
        baseRefName: "develop",
        title: "코드 리뷰",
        body: "## 작업 내역\n- [x] 변경\n\n|A|B|\n|--|--|\n|1|2|",
        url: msg.url,
        number: 126,
        isDraft: a.dir === "r2",
        unresolvedCount: a.dir === "r2" ? 0 : 1,
        reviewDecision: a.dir === "r2" ? "REVIEW_REQUIRED" : "APPROVED",
        latestReviews: { nodes: [review] },
        reviews: {
          nodes: [
            review,
            {
              ...review,
              id: "reply-review",
              body: "",
              state: "COMMENTED",
              submittedAt: "2026-12-29T16:00:00Z",
            },
          ],
        },
        comments: { nodes: [msg] },
        reviewThreads: { totalCount: 2 },
      },
    },
    threads: [false, true].map((isResolved) => ({
      path: "src/test.ts",
      line: 42,
      id: "thread-" + isResolved,
      viewerCanReply: true,
      isResolved,
      comments: {
        nodes: isResolved
          ? [
              msg,
              {
                ...msg,
                body: "수정 반영했습니다",
                pullRequestReview: { id: "reply-review" },
              },
            ]
          : [msg],
      },
    })),
    log: "abcde\t2026-12-30\tDev\t초기 작업",
    unpushed: "",
    commitFiles: ["src/a/foo.ts", "src/b/bar.ts"].map((file) => ({
      file,
      code: "M",
      old: "a",
      new: "b",
      add: "1",
      del: "1",
    })),
    content:
      a.base === "b".repeat(40)
        ? "last review"
        : "const value = " + (a.base === "a" ? 1 : 2),
  }[a.action];
};
