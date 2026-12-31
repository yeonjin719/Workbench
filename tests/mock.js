export const getCurrentWindow = () => ({
  onCloseRequested: async () => {},
  setSimpleFullscreen: async (on) => {
    window.chatFullscreen = on;
  },
});
export const listen = async (name, fn) => {
  (window.listeners ??= {})[name] = fn;
};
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
  if (cmd === "live_thread")
    return args.id === window.chatStart?.id ? "new-thread" : null;
  if (cmd === "memory_pressure") return window.pressure || 1;
  if (cmd === "processes")
    return {
      pressure: window.pressure || 1,
      list: [{ id: 1, pid: "42", name: "node", rss: "4096", port: "*:3010" }],
    };
  if (cmd === "start" && args.job === "codex") {
    window.chatStart = args;
    window.listeners.output({
      payload: [
        args.id,
        Array.from(new TextEncoder().encode("\x1b[?2004hCodex ready")),
      ],
    });
    return 42;
  }
  if (cmd === "start") (window.starts ??= []).push(args.job);
  if (cmd === "attachment_input") {
    window.attachmentsSent = args;
    return;
  }
  if (cmd === "input" && window.chatStart?.id === args.id)
    window.chatText = args.text;
  if (cmd === "input" && args.text === "\x03")
    (window.stopped ??= []).push(args.id);
  if (a?.action === "status" && a.dir === "r" && window.hold)
    await new Promise((resolve) => (window.resume = resolve));
  if (cmd !== "request") return;
  if (a.action === "getRoot") return null;
  if (a.action === "chooseRoot") return window.chosenRoot ?? null;
  if (a.action === "defaultRoot")
    return "/Users/demo/Documents/Workbench/CurrentTasks";
  if (a.action === "content" && ["svgA", "svgB"].includes(a.base))
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" height="32" width="' +
      (a.base === "svgA" ? 12 : 24) +
      '"/>'
    );
  if (a.action === "read" && a.file === "src/r2.ts")
    return "/** 두 배로 계산\n * @param n 입력값\n * @returns <b>결과</b>\n */\nexport function twice(n: number) {return n * 2}\ntwice(5)";
  if (a.action === "read" && a.file === "zz-readme.MD")
    return "# 문서\n\n- [x] 완료\n\n|표|\n|---|\n|값|\n\n<script>bad()</script>";
  if (a.action === "read" && a.file === "zz-preview.svg")
    return '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="32"><rect width="48" height="32" fill="red"/></svg>';
  if (a.action === "createTask") {
    window.createdTask = { dir: "tasks/" + a.name, title: a.name, repos: [] };
    return window.createdTask.dir;
  }
  if (a.action === "chatThreads" && a.dir === window.createdTask?.dir)
    return [];
  if (
    a.action === "status" &&
    (a.dir === "t" || a.dir === window.createdTask?.dir)
  )
    window.folderGit = true;
  const testPR = {
    id: "test",
    additions: 4,
    deletions: 2,
    changedFiles: 1,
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
  if (a.action === "previewDevelop" && window.conflict)
    return {
      conflict: true,
      active: window.conflict === "active",
      target: "dev",
      base: "abcdef",
      source: "123456",
      branch: "feature",
      tree: "tree",
      files: [
        { file: "src/a.ts", ours: "a", theirs: "b" },
        { file: "src/b.ts", ours: "a" },
      ],
    };
  if (a.action === "mergeResult")
    return "<<<<<<< develop\nconst a = 1\n=======\nconst a = 2\n>>>>>>> feature";
  if (a.action === "abortDevelop") {
    window.aborted = true;
    return "취소";
  }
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
  if (a.action === "notificationTarget") return window.clicked || null;
  if (a.action === "pinWaiting") {
    window.pins = JSON.parse(a.items);
    window.pinCount = (window.pinCount || 0) + 1;
    return;
  }
  if (a.action === "notifyDone") window.notificationId = a.id;
  if (a.action === "notifyDone")
    window.notifications = (window.notifications || 0) + 1;
  if (a.action === "finder")
    window.revealed = a.file ? a.dir + "/" + a.file : a.dir;
  if (a.action === "previewTaskRemoval")
    return {
      files: ["TASK.md"],
      trees: window.withTree
        ? [{ dir: a.dir + "/work", branch: "feature", ignored: [".env"] }]
        : [],
    };
  if (a.action === "removeTask") {
    window.removedTask = a.dir;
    window.createdTask = undefined;
  }
  if (a.action === "removeWorktree") window.removed = a.dir;
  if (a.action === "copyPR") window.copied = a.url;
  return {
    mine: { issueCount: 1, nodes: [testPR], pageInfo: { hasNextPage: false } },
    chatThreads: [{ id: "abcdefgh", title: "Test thread", updated: 123456789 }],
    chat: {
      stamp: "s",
      state: "done",
      messages: [
        { role: "user", text: "Hello" },
        { role: "assistant", text: "<b>reply</b>" },
      ],
    },
    activity: [
      ...(window.waiting || []),
      {
        id: "abcdefgh",
        state: window.done ? "done" : "running",
        turn: "abc",
        at: new Date().toISOString(),
        cwd: "r",
        name: "Test thread",
        stamp: Date.now(),
      },
    ],
    stats: {
      work: { "src/shared.ts": [2, 1] },
      branch: { "src/committed.ts": [3, 2] },
    },
    prFiles: [{ path: "sample.ts", additions: 4, deletions: 2 }],
    prDetail: testPR,
    scan: window.onlyNewTask
      ? [window.createdTask].filter(Boolean)
      : [
          ...(window.createdTask ? [window.createdTask] : []),
          {
            dir: "t",
            title: "업무",
            repos: [
              { dir: "r", name: "Astro" },
              { dir: "r2", name: "Next", taskLinks: "demo/next/126" },
            ].filter((repo) => repo.dir !== window.removed),
          },
        ],
    range: {
      start: "abc",
      end: "123456789",
      base: a.prBase ? "origin/" + a.prBase : a.base,
      reason: a.prBase ? "PR 대상" : "직접 선택",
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
    branches: "main\norigin/develop\norigin/fix/search",
    blob: a.base === "123456789" ? "new" : "old",
    previewRemove: {
      dir: a.dir,
      branch: "fix/session-expired",
      head: "abcdef123456",
      ignored: [".astro/", "local.example.com-key.pem", "node_modules/"],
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
    files:
      "style.css\0src/r2.ts\0src/test.tsx\0zz-preview.svg\0zz-readme.MD\0src/테스트 image.GIF\0",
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
        headRefName:
          a.taskLinks === "demo/next/126" ? "feature/logo" : "feature",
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
        changedFiles: 1,
        additions: 4,
        deletions: 2,
        headRefName:
          a.taskLinks === "demo/next/126" ? "feature/logo" : "feature",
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
    log: "b c\tabcde\t2026-12-30\tDev\tHEAD -> feature\t초기 작업\nd\tb\t2026-12-29\tDev\t\tleft\nd\tc\t2026-12-29\tDev\t\tright\n\td\t2026-12-28\tDev\t\troot",
    unpushed: "",
    blame: {
      sha: "123",
      author: "Test Author",
      time: "12345678",
      summary: "review",
    },
    image:
      "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
    commitFiles: [
      "src/a/foo.ts",
      "src/b/bar.ts",
      "img.png",
      "logo.svg",
      "notes.md",
    ].map((file) => ({
      file,
      code: "M",
      old: file === "logo.svg" ? "svgA" : "a",
      new: file === "logo.svg" ? "svgB" : "b",
      add: "1",
      del: "1",
    })),
    content:
      a.base === "b".repeat(40)
        ? "last review"
        : "const value = " + (a.base === "a" ? 1 : 2),
  }[a.action];
};
