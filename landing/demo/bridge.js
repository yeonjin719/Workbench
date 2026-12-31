import { repos, tasks, changes, modify } from "./data";
const listeners = new Map(),
  sessions = new Map();
export const listen = async (name, fn) => {
  listeners.set(name, fn);
  return () => listeners.delete(name);
};
export const getCurrentWindow = () => ({
  onCloseRequested: async () => {},
  setSimpleFullscreen: async () => {},
});
const all = [...repos.values()];
const byId = (id) => all.find((r) => r.pr.id === id) || all[0];
const output = (id, text) =>
  listeners.get("output")?.({
    payload: [id, new TextEncoder().encode(text.replaceAll("\n", "\r\n"))],
  });
function prompt(r) {
  return (
    "\x1b[36m" + r.name + "\x1b[0m git:(\x1b[32m" + r.branch + "\x1b[0m) $ "
  );
}
function tests(r) {
  return (
    "\x1b[32m✓\x1b[0m " +
    r.file.replace(".ts", ".test.ts") +
    "\n\n Test Files  1 passed (1)\n      Tests  1 passed (1)\n"
  );
}
function input(id, text) {
  const s = sessions.get(id);
  if (!s) return;
  const { r, chat } = s;
  for (const c of text.replace(/\x1b\[20[01]~/g, "")) {
    if (c === "\x7f") {
      if (s.line) {
        s.line = s.line.slice(0, -1);
        output(id, "\b \b");
      }
      continue;
    }
    if (c !== "\r" && c !== "\n" && c !== "\x03") {
      if (c >= " " && s.line.length < 2000) {
        s.line += c;
        output(id, c);
      }
      continue;
    }
    const line = s.line.trim();
    s.line = "";
    output(id, "\n");
    if (line === "exit" || line === "/exit") {
      sessions.delete(id);
      listeners.get("ended")?.({ payload: [id, 0] });
      return;
    }
    if (c !== "\x03" && line) {
      if (chat) {
        const value = modify(r);
        output(
          id,
          `[데모] ${r.file} · ${r.constant} = ${value}\n변경 탭에서 수정된 내용을 확인하세요.\n`,
        );
        document.querySelector("#refresh").click();
      } else if (line === "pwd") output(id, r.dir + "\n");
      else if (line === "ls") output(id, "src  package.json  README.md\n");
      else if (line === "git branch")
        output(id, "* " + r.branch + "\n  develop\n");
      else if (line.startsWith("git status"))
        output(
          id,
          changes(r)
            .map((f) => (f.kind === "work" ? " M " : "M  ") + f.file)
            .join("\n") + "\n",
        );
      else if (line.startsWith("npm test")) output(id, tests(r));
      else if (line === "clear") output(id, "\x1b[2J\x1b[H");
      else
        output(
          id,
          "Demo: pwd · ls · git status · git branch · npm test · clear · exit\n",
        );
    }
    output(id, chat ? "› " : prompt(r));
  }
}
export async function invoke(cmd, args = {}) {
  const { a, id, job } = args;
  const dir = a?.dir || args.dir;
  const r = repos.get(dir) || byId(a?.id);
  if (cmd === "start") {
    const chat = job === "codex";
    sessions.set(id, { r, chat, line: "" });
    setTimeout(
      () =>
        output(
          id,
          chat
            ? "\x1b[?2004hCodex · 데모 세션\n수정 요청을 보내면 예제 설정값이 변경됩니다.\n› "
            : prompt(r) + "npm test\n\n" + tests(r) + "\n" + prompt(r),
        ),
      70,
    );
    return id;
  }
  if (cmd === "input") return input(id, args.text);
  if (cmd === "attachment_input")
    throw Error("데모에서는 첨부 파일을 전송하지 않습니다.");
  if (cmd === "memory_pressure") return 1;
  if (cmd === "processes")
    return {
      pressure: 1,
      list: [...sessions].map(([id, s]) => ({
        id,
        pid: String(4100 + id),
        name: s.chat ? "codex" : "zsh",
        rss: "4096",
        port: "",
      })),
    };
  if (cmd !== "request") return;
  const { file, action, base } = a;
  const f = r.files.get(file);
  const thread = {
    id: r.pr.id,
    path: r.file,
    line: 4,
    isResolved: false,
    viewerCanReply: true,
    comments: { nodes: r.comments },
  };
  const now = new Date().toISOString();
  switch (action) {
    case "scan":
      return tasks;
    case "status":
      return {
        head: "ab12345678",
        branch: r.branch,
        sync: "",
        changes: changes(r),
      };
    case "stats":
      return {
        work: Object.fromEntries(
          [...r.files.keys()].map((k) => [k, k === r.file ? [3, 2] : [1, 1]]),
        ),
        branch: { [r.file]: [1, 1] },
      };
    case "read":
      return file === "TASK.md"
        ? "## 진행 중\n" +
            (tasks.find((x) => x.dir === dir)?.title || r.subject)
        : f?.text || "";
    case "files":
      return [...r.files.keys()].join("\0") + "\0";
    case "search":
      return [...r.files]
        .flatMap(([name, v]) =>
          v.text
            .split("\n")
            .flatMap((s, i) =>
              s.includes(a.query)
                ? ["./" + name + ":" + (i + 1) + ":" + s]
                : [],
            ),
        )
        .join("\n");
    case "save":
      if (f) {
        f.text = a.text;
        f.revision++;
      }
      return;
    case "blob":
      return base === "HEAD"
        ? f.base
        : !base
          ? f.index
          : base === "abc1234"
            ? f.base
            : f.text;
    case "add":
    case "unstage":
      f.index = action === "add" ? f.text : f.base;
      f.revision++;
      return "데모 · " + action;
    case "commit":
      for (const v of r.files.values()) v.base = v.index;
      r.log.unshift(a.text);
      return "데모 커밋 완료";
    case "branches":
      return "develop\nmain\norigin/develop";
    case "range":
      return {
        start: "abc1234",
        end: "ab12345678",
        base: a.prBase || "develop",
        reason: "PR 대상",
        files: ":100644 100644 abc " + "b".repeat(40) + " M\0" + r.file + "\0",
      };
    case "log":
      return [
        ...r.log,
        "feat: " + r.subject + " 개선",
        "test: 경계값 검증",
        "chore: 기본 설정",
      ]
        .map((text, i, arr) =>
          [
            i === arr.length - 1 ? "" : "ab12345" + (i + 1),
            "ab12345" + i,
            "2026-12-30",
            "Alex",
            i ? "" : "HEAD -> " + r.branch,
            text,
          ].join("\t"),
        )
        .join("\n");
    case "unpushed":
      return "";
    case "commitFiles":
      return [
        { file: r.file, code: "M", old: "a", new: "b", add: "3", del: "2" },
      ];
    case "content":
      return base === "a" ? r.files.get(r.file).base : r.files.get(r.file).text;
    case "blame":
      return {
        sha: "ab12345678",
        author: "Alex",
        time: "1798500000",
        summary: r.subject + " 개선",
      };
    case "prStatus":
    case "pr":
      return { pr: r.pr, head: r.branch };
    case "mine":
      return {
        issueCount: all.length,
        nodes: all.map((x) => x.pr),
        pageInfo: { hasNextPage: false },
      };
    case "prDetail":
      return r.pr;
    case "prFiles":
      return [{ path: r.file, additions: 3, deletions: 2 }];
    case "threads":
      return [structuredClone(thread)];
    case "reply": {
      const reply = {
        author: { login: "demo" },
        body: a.text,
        createdAt: now,
        url: r.pr.url,
      };
      r.comments.push(reply);
      return reply;
    }
    case "activity":
      return all.map((x, i) => ({
        id: x.pr.id,
        state: i === 0 ? "running" : "done",
        turn: "demo",
        at: now,
        cwd: x.dir,
        name: x.subject,
        stamp: 1,
      }));
    case "chatThreads":
      return [{ id: r.pr.id, title: r.subject, updated: Date.now() }];
    case "recentChat":
    case "chat":
      return {
        stamp: "demo",
        state: "done",
        messages: [
          { role: "user", text: r.subject + " 설정과 테스트를 확인해 줘." },
          {
            role: "assistant",
            text:
              r.file +
              "에서 " +
              r.constant +
              " 값을 " +
              r.after +
              "으로 변경했습니다.\n\n" +
              r.comments[0].body +
              "\n\n이어가기를 눌러 예제 수정을 요청해 보세요.",
          },
        ],
      };
    case "notificationTarget":
    case "notifyDone":
    case "pinWaiting":
      return null;
    default:
      throw Error("데모에서는 사용할 수 없는 기능입니다. · " + action);
  }
}
// Open the built-in terminal once the app has selected its first worktree.
const ready = new MutationObserver(() => {
  const button = document.querySelector("#top [data-id=terminal]");
  if (!button || !document.querySelector("#changeFiles .active")) return;
  ready.disconnect();
  button.click();
});
ready.observe(document.body, { childList: true, subtree: true });
