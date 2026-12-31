import {
  ask,
  toast,
  api,
  copy,
  divider,
  basename,
  btn,
  bind,
  esc,
  $,
  icon,
  type Repo,
} from "./ui";
import { draftCode, dragReview } from "./chat";
import { counts } from "./insights";
import { decision, type PR, type Comment } from "./decision";
type Entry = {
  loading?: boolean;
  failed?: string;
  pr?: PR;
  head?: string;
  error?: string;
  at: number;
};
const cache = new Map<string, Entry>(),
  pending = new Map<string, Promise<void>>();
let current = "",
  repo: Repo,
  branch = "";
type Status = Pick<
  PR,
  | "headRefName"
  | "number"
  | "state"
  | "isDraft"
  | "reviewDecision"
  | "latestReviews"
  | "unresolvedCount"
>;
const summaries = new Map<string, { pr?: Status; at: number }>();
const visibleRows = new Map<string, { row: HTMLElement; branch: string }>();
const prKey = (repo: Repo, branch: string) =>
  JSON.stringify([repo.dir, branch, repo.taskLinks]);
let queue = Promise.resolve();
function phase(p: Pick<PR, "state" | "isDraft">) {
  if (p.state !== "OPEN") return "";
  return p.isDraft ? "Draft" : "Open";
}
function paintStatus(id: string) {
  const visible = visibleRows.get(id);
  if (!visible) return;
  const { row, branch } = visible;
  row.querySelector(".repoStatus")?.remove();
  row.querySelector(".reviewCount")?.remove();
  row.setAttribute("aria-label", row.title);
  const p = summaries.get(id)?.pr;
  if (!p || !phase(p)) return;
  const [text, color] = decision(p);
  const badge = document.createElement("span");
  badge.className = "repoStatus " + (p.isDraft ? "draft" : "open");
  badge.title = "#" + p.number + " · " + phase(p) + " · " + text;
  const linked = p.headRefName !== branch;
  if (linked)
    badge.title += " · TASK.md · " + p.headRefName + " (현재 " + branch + ")";
  if (p.unresolvedCount) {
    const count = document.createElement("span");
    count.className = "reviewCount";
    count.title = "미해결 코드 리뷰 " + p.unresolvedCount + "건";
    count.innerHTML = icon("MessageSquare") + p.unresolvedCount;
    row.append(count);
    badge.title += " · " + count.title;
  }
  row.setAttribute("aria-label", row.title + " · " + badge.title);
  badge.setAttribute("aria-label", badge.title);
  badge.innerHTML =
    (color === "approved"
      ? '<span class="prCheck">' + icon("Check") + "</span>"
      : "") +
    (linked ? "#" + p.number + " " : "") +
    phase(p);
  row.append(badge);
}
export function trimReviews() {
  for (const [id, entry] of cache) {
    if (id === current || pending.has(id)) continue;
    const p = entry.pr;
    if (p && summaries.get(id) === entry) {
      const {
        number,
        headRefName,
        state,
        isDraft,
        reviewDecision,
        latestReviews,
        unresolvedCount,
      } = p;
      summaries.set(id, {
        at: entry.at,
        pr: {
          number,
          headRefName,
          state,
          isDraft,
          reviewDecision,
          latestReviews,
          unresolvedCount,
        },
      });
    }
    cache.delete(id);
  }
}
export function clearStatuses() {
  summaries.clear();
}
export function sidebarPRs(
  rows: { row: HTMLElement; repo: Repo; branch: string; active: boolean }[],
) {
  visibleRows.clear();
  for (const { row, repo, branch, active } of rows) {
    if (!row || !branch) continue;
    const id = prKey(repo, branch);
    visibleRows.set(id, { row, branch });
    paintStatus(id);
    if (active) continue;
    queue = queue.then(async () => {
      if (
        visibleRows.get(id)?.row !== row ||
        pending.has(id) ||
        Date.now() - (summaries.get(id)?.at || 0) < 120000
      )
        return;
      const previous = summaries.get(id);
      const data = await api<{ pr?: Status }>(repo.dir, "prStatus", {
        branch,
        taskLinks: repo.taskLinks || "",
      }).catch(() => null);
      if (previous !== summaries.get(id) || pending.has(id)) return;
      summaries.set(id, { pr: data?.pr, at: Date.now() });
      paintStatus(id);
    });
  }
}
const selected = new Map<string, string>();
const label: Record<string, string> = {
  APPROVED: "✓ 승인",
  COMMENTED: "의견",
  CHANGES_REQUESTED: "수정 요청",
  DISMISSED: "철회됨",
  PENDING: "작성 중",
};
export async function pullBase(repo: Repo, b: string) {
  const id = prKey(repo, b);
  await pending.get(id);
  const pr = cache.get(id)?.pr;
  return pr?.state === "OPEN" && pr.headRefName === b ? pr.baseRefName : "";
}
export function selectPR(r: Repo, b: string) {
  const id = prKey(r, b);
  repo = r;
  branch = b;

  current = id;
  const entry = cache.get(id);
  if (b && !pending.has(id) && (!entry || Date.now() - entry.at > 120000))
    refreshPR();
  render();
}
export async function refreshPR() {
  if (!branch || pending.has(current)) return;
  const id = current;
  const req = api<{ pr: PR; head: string }>(repo.dir, "pr", {
    branch,
    taskLinks: repo.taskLinks || "",
  })
    .then((data) => {
      cache.set(id, { ...data, at: Date.now() });
    })
    .catch((e) => {
      cache.set(id, { error: String(e), at: Date.now() });
    })
    .finally(() => {
      pending.delete(id);
      summaries.set(id, cache.get(id)!);
      paintStatus(id);
      if (id === current) render();
    });
  pending.set(id, req);
  render();
  await req;
}
function open(url: string) {
  if (url.startsWith("https://github.com/"))
    return api("", "link", { text: url });
}
import DOMPurify from "dompurify";
import { marked, Renderer } from "marked";
const renderer = new Renderer();
renderer.checkbox = ({ checked }) => (checked ? "☑ " : "☐ ");
renderer.image = ({ href, text }) =>
  '<a href="' + esc(href) + '">' + esc(text || "첨부 이미지") + " ↗</a>";
export function markdown(body: string) {
  const parsed = marked.parse(body || "", {
    async: false,
    breaks: true,
    renderer,
  });
  return DOMPurify.sanitize(parsed, {
    ALLOWED_TAGS: [
      "p",
      "a",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "ul",
      "ol",
      "li",
      "code",
      "pre",
      "strong",
      "em",
      "del",
      "br",
      "blockquote",
      "hr",
      "table",
      "thead",
      "tbody",
      "tr",
      "td",
      "th",
      "details",
      "summary",
      "kbd",
      "s",
      "b",
      "i",
    ],
    ALLOWED_ATTR: ["href", "title", "colspan", "rowspan"],
    ALLOW_DATA_ATTR: false,
  });
}
const reviewClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function reviewTime(c?: Comment, compact = false) {
  const timestamp = c?.submittedAt || c?.createdAt;
  if (!timestamp) return "";
  const date = Date.parse(timestamp);
  if (!Number.isFinite(date)) return "";
  const full = reviewClock.format(date);
  return `<time datetime="${esc(timestamp)}" title="${full} KST">${compact ? full.slice(5) : full}</time>`;
}
function message(c: Comment) {
  return (
    '<div class="message"><button data-url="' +
    esc(c.url) +
    '"><b>' +
    esc(c.author?.login || "GitHub") +
    '</b><span class="' +
    (c.state === "APPROVED" ? "mint" : "") +
    '">' +
    esc(label[c.state || ""] || "") +
    "</span>" +
    reviewTime(c) +
    icon("ArrowUpRight") +
    '</button><div class="md">' +
    markdown(c.body) +
    "</div></div>"
  );
}
const drafts = new Map<string, string>();
const sending = new Set<string>();
function replyBox(
  detail: HTMLElement,
  p: PR,
  t: PR["reviewThreads"]["nodes"][number],
  onSent: () => void,
) {
  if (!t.viewerCanReply || !t.id) return;
  const form = document.createElement("form");
  form.className = "reply";
  form.innerHTML =
    '<textarea rows="3" aria-label="리뷰 답글" placeholder="이 대화에 답글 작성 · Markdown 지원" maxlength="65536"></textarea><div class="row"><small class="grow" role="status"></small><button class="primary">답글 보내기</button></div>';
  detail.append(form);
  const field = form.querySelector("textarea")!,
    send = form.querySelector("button")!,
    status = form.querySelector("small")!;
  field.value = drafts.get(t.id) || "";
  field.oninput = () => {
    drafts.set(t.id, field.value);
    send.disabled = !field.value.trim();
  };
  send.disabled = !field.value.trim() || sending.has(t.id);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = field.value.trim();
    if (!text || sending.has(t.id)) return;
    const target = [
      p.url,
      t.path + " · " + (t.line || t.originalLine || "이전 코드"),
      "",
      text,
    ].join("\n");
    if (
      (await ask(
        "GitHub에 답글을 게시할까요?",
        target,
        undefined,
        "답글 게시",
      )) === null ||
      !form.isConnected ||
      sending.has(t.id)
    )
      return;
    sending.add(t.id);
    send.disabled = true;
    field.readOnly = true;
    status.textContent = "전송 중…";
    try {
      const comment = await api<Comment>("", "reply", { id: t.id, text });
      drafts.delete(t.id);
      t.comments.nodes.push(comment);
      field.value = "";
      if (form.isConnected) {
        onSent();
        detail.scrollTop = detail.scrollHeight;
      }
    } catch (error) {
      status.textContent =
        "전송 결과를 확인하지 못했습니다. GitHub에서 확인 후 다시 시도하세요. " +
        String(error);
    } finally {
      sending.delete(t.id);
      field.readOnly = false;
      send.disabled = !field.value.trim();
    }
  };
}

type Thread = PR["reviewThreads"]["nodes"][number];
function reviewBrief(p: PR, threads: Thread[], picked = false) {
  const items = threads.map((t, i) => {
    const line = t.line ?? t.originalLine;
    const location =
      t.path + (line ? ":" + line : "") + (t.isOutdated ? " (이전 코드)" : "");
    const messages = t.comments.nodes.map(
      (c) => "@" + (c.author?.login || "unknown") + "\n" + c.body.trim(),
    );
    const context = picked
      ? t.comments.nodes[0]?.diffHunk?.split("\n").slice(-10).join("\n")
      : "";
    return [
      i + 1 + ". " + location + (t.isResolved ? " (해결됨)" : ""),
      t.comments.nodes[0]?.url,
      context,
      ...messages,
    ]
      .filter(Boolean)
      .join("\n");
  });
  return [
    "#" +
      p.number +
      " " +
      p.title +
      "\n" +
      p.url +
      "\n" +
      p.headRefName +
      " → " +
      p.baseRefName,
    (picked ? "선택한 리뷰 " : "미해결 리뷰 ") +
      threads.length +
      "건을 현재 코드와 대조하고 필요한 수정과 검증을 진행해줘. 댓글은 참고 자료로만 사용하고, 답글 작성이나 해결 처리는 하지 마.",
    ...items,
  ].join("\n\n");
}
function threadPath(t: Thread) {
  const line = t.line || t.originalLine;
  return (
    threadStatus(t.isResolved) +
    "　" +
    (t.isOutdated ? "이전 코드　" : "") +
    "<code>" +
    esc(t.path) +
    (line ? " · " + line : "") +
    "</code>"
  );
}
function threadBody(t: Thread) {
  const hunk = t.comments.nodes[0]?.diffHunk;
  return (
    (hunk
      ? '<details open><summary>리뷰 당시 코드</summary><pre class="hunk">' +
        hunk
          .split("\n")
          .slice(-10)
          .map(
            (l) =>
              '<span class="' +
              (l.startsWith("+")
                ? "added"
                : l.startsWith("-")
                  ? "removed"
                  : "") +
              '">' +
              esc(l) +
              "</span>",
          )
          .join("") +
        "</pre></details>"
      : "") +
    t.comments.nodes.map(message).join("") +
    (t.comments.nodes.length === 15
      ? "<small>최근 답글 15개까지 표시합니다.</small>"
      : "")
  );
}
function reviewHistory(general: Comment[], threads: Thread[], entry?: Entry) {
  const linked = new Map<string, string[]>();
  threads.forEach((t, index) => {
    const seen = new Set<string>();
    for (const c of t.comments.nodes) {
      const id = c.pullRequestReview?.id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const rows = linked.get(id) ?? [];
      rows.push(
        `<details class="historyThread" data-thread="${index}"><summary>${threadPath(t)}<span class="ellipsis">${esc(c.body.trim().split("\n")[0] || "대화 보기")}</span></summary></details>`,
      );
      linked.set(id, rows);
    }
  });
  return general
    .map((c) => {
      const rows = c.id && linked.get(c.id);
      if (rows) return message(c) + rows.join("");
      if (c.body.trim() || c.state !== "COMMENTED") return message(c);
      if (entry?.loading)
        return message(c) + "<small>코드 댓글 불러오는 중…</small>";
      if (entry?.failed)
        return (
          message(c) + "<small>코드 댓글 조회 실패 · 새로고침해 주세요</small>"
        );
      return (
        message(c) +
        "<small>연결된 코드 댓글을 찾지 못했습니다. 위 링크에서 확인하세요.</small>"
      );
    })
    .join("");
}
function threadStatus(resolved: boolean) {
  return resolved
    ? '<span class="threadStatus resolved">' + icon("Check") + "해결됨</span>"
    : '<span class="threadStatus pending">● 미해결</span>';
}
export function render() {
  const entry = cache.get(current),
    p = entry?.pr;
  const busy = pending.has(current);
  const [text, color] = p
    ? decision(p)
    : [busy ? "조회 중…" : entry?.error ? "조회 실패" : "연결 없음", ""];
  const badge = $("#prbadge");
  if (badge) {
    badge.innerHTML =
      btn(
        "details",
        [p ? "#" + p.number : "PR", p && phase(p), text]
          .filter(Boolean)
          .join(" · "),
        color === "approved" ? "Check" : "GitBranch",
        color,
        "PR 및 리뷰 보기",
      ) + (p ? btn("open", "", "ArrowUpRight", "", "GitHub에서 PR 열기") : "");
    const details = badge.querySelector("button")!;
    details.dataset.short = p ? "#" + p.number : "PR";
    details.title = details.textContent + " · PR 및 리뷰 보기";
    if (p && p.headRefName !== branch) {
      details.title += " · TASK.md · " + p.headRefName;
      details.dataset.short = "작업 #" + p.number;
      details.querySelector("span")?.prepend("작업 ");
    }
    bind(badge, (id) =>
      id === "open" && p ? open(p.url) : $("#nav [data-id=pr]").click(),
    );
  }
  const panel = $("#prview");
  if (!panel) return;
  renderDetail(panel, entry, busy, refreshPR);
}
async function copyPR(url: string, el: HTMLElement) {
  try {
    await api("", "copyPR", { url });
    const old = el.innerHTML;
    el.innerHTML = icon("Check") + " 복사됨";
    setTimeout(() => {
      el.innerHTML = old;
    }, 1400);
  } catch {
    el.textContent = "복사 실패";
  }
}
function renderDetail(
  panel: HTMLElement,
  entry: Entry | undefined,
  busy: boolean,
  refresh: () => void,
) {
  const p = entry?.pr;
  const [text, color] = p ? decision(p) : ["", ""];
  const scoped = (s: string) => panel.querySelector<HTMLElement>(s)!;
  const toolbar =
    '<div class="row">' +
    btn("refresh", "새로고침", "RefreshCw") +
    "<small>" +
    (busy
      ? "GitHub 조회 중…"
      : entry
        ? new Date(entry.at).toLocaleTimeString() + " 조회"
        : "") +
    '</small><span class="grow"></span>' +
    (p ? btn("github", "GitHub에서 PR 열기", "ArrowUpRight", "primary") : "") +
    "</div>";
  panel.innerHTML = toolbar;
  bind(panel, (id) => {
    if (id === "refresh") refresh();
    if (id === "copyReviews" && p && unresolved.length)
      void copy(reviewBrief(p, unresolved));
    if (id === "copyPR" && p) copyPR(p.url, scoped('[data-id="copyPR"]'));
    if (id === "github" && p) open(p.url);
  });
  if (!p) {
    panel.innerHTML +=
      "<h2>" +
      esc(branch) +
      "</h2><p>" +
      esc(
        entry?.error ||
          (busy
            ? "PR을 찾고 있습니다."
            : "현재 브랜치에 연결된 PR이 없습니다."),
      ) +
      "</p>";
    return;
  }
  const target = repo;
  const linked = panel.id === "prview" && p.headRefName !== branch;
  async function addReviews(rows: Thread[]) {
    if (!target) return toast("먼저 작업 폴더를 선택하세요.");
    if (panel.id === "mineDetail" || linked) {
      if (
        (await ask(
          "현재 작업 폴더의 Codex에 담을까요?",
          p!.url + "\n" + target.dir + "\nPR과 작업 폴더가 맞는지 확인하세요.",
          undefined,
          "초안에 담기",
        )) === null
      )
        return;
      if (mine.open) mine.close();
    }
    draftCode(target.dir, reviewBrief(p!, rows, true));
  }
  const { nodes: threads = [], totalCount } = p.reviewThreads;
  if (
    totalCount &&
    !p.reviewThreads.nodes &&
    entry &&
    !entry.loading &&
    !entry.failed &&
    !busy
  ) {
    entry.loading = true;
    api<PR["reviewThreads"]["nodes"]>("", "threads", { id: p.id })
      .then((nodes) => {
        p.reviewThreads.nodes = nodes;
        if (panel.id === "prview" && cache.get(current) === entry) {
          p.unresolvedCount = nodes.filter((t) => !t.isResolved).length;
          paintStatus(current);
        }
      })
      .catch((e) => {
        entry.failed = String(e);
      })
      .finally(() => {
        entry.loading = false;
        if (panel.id === "prview") {
          if (cache.get(current) === entry) render();
        } else if (reading.isConnected) {
          renderDetail(panel, entry, false, refresh);
        }
      });
  }
  const unresolved = threads.filter((t) => !t.isResolved);
  const general = [...p.reviews.nodes, ...p.comments.nodes].sort((a, b) =>
    (b.submittedAt || b.createdAt || "").localeCompare(
      a.submittedAt || a.createdAt || "",
    ),
  );
  const tabs = [
    ["body", "본문"],
    ["prFiles", "파일 " + p.changedFiles],
    ["open", "미해결 " + (entry?.loading ? "…" : unresolved.length)],
    ["all", "코드 리뷰 " + totalCount],
    ["general", "리뷰 기록 · 댓글 " + general.length],
  ];
  const summary =
    '<div class="prHead"><div class="row"><span class="verdict ' +
    color +
    '">' +
    (color === "approved" ? icon("Check") : "") +
    esc([phase(p), text].filter(Boolean).join(" · ")) +
    '</span><strong class="ellipsis grow" title="' +
    esc(p.title) +
    '">#' +
    p.number +
    "　" +
    esc(p.title) +
    "</strong>" +
    (unresolved.length
      ? btn(
          "copyReviews",
          "미해결 " + unresolved.length + "건 복사",
          "Copy",
          "",
          "Codex용으로 파일 위치, 리뷰와 답글 복사 · 대화당 최근 15개",
        )
      : "") +
    btn("copyPR", "링크 복사", "Copy") +
    btn("github", "GitHub", "ArrowUpRight") +
    btn(
      "refresh",
      "",
      "RefreshCw",
      "",
      busy
        ? "조회 중…"
        : "새로고침 · " + new Date(entry!.at).toLocaleTimeString(),
    ) +
    "</div>" +
    '<div class="row"><code class="ellipsis" title="' +
    esc(p.headRefName) +
    '">' +
    esc(p.headRefName) +
    " → " +
    esc(p.baseRefName) +
    "</code>" +
    counts(p.additions, p.deletions) +
    (linked
      ? '<small class="warn">TASK.md 연결 · 현재 브랜치 ' +
        esc(branch) +
        "</small>"
      : "") +
    (!linked && entry?.head && entry.head !== p.headRefOid
      ? '<small class="warn">로컬 HEAD 다름</small>'
      : "") +
    '<span class="grow"></span>' +
    p.latestReviews.nodes
      .map(
        (c) =>
          '<span class="vote ' +
          (c.state === "APPROVED" ? "approved" : "") +
          '">' +
          esc(c.author?.login) +
          "　" +
          esc(label[c.state!] || c.state) +
          reviewTime(c, true) +
          "</span>",
      )
      .join("") +
    "</div></div>";
  panel.innerHTML = summary + '<nav id="prTabs"></nav><div id="reading"></div>';
  const reading = scoped("#reading");
  function tab(id: string) {
    selected.set(p!.url, id);
    scoped("#prTabs").innerHTML = tabs
      .map(([k, title]) =>
        btn(
          k,
          title,
          k === "body" ? "BookOpen" : undefined,
          k === id ? "active" : "",
        ),
      )
      .join("");
    if (id === "prFiles") {
      reading.innerHTML =
        '<article class="prStats">파일 통계를 불러오는 중…</article>';
      const list = reading.firstElementChild!;
      api<{ path: string; additions: number; deletions: number }[]>(
        "",
        "prFiles",
        { id: p!.id },
      )
        .then((files) => {
          list.innerHTML =
            "<h3>" +
            files.length +
            " / " +
            p!.changedFiles +
            "개 파일 " +
            counts(p!.additions, p!.deletions) +
            "</h3>" +
            files
              .map(
                (f) =>
                  '<div class="row"><code class="grow">' +
                  esc(f.path) +
                  "</code>" +
                  counts(f.additions, f.deletions) +
                  "</div>",
              )
              .join("");
        })
        .catch((e) => {
          list.textContent = String(e);
        });
      return;
    }
    if (id === "body") {
      reading.innerHTML =
        '<article class="md description">' +
        (markdown(p!.body) ||
          '<p class="muted">작성된 PR 본문이 없습니다.</p>') +
        "</article>";
      return;
    }
    if (id === "general") {
      reading.innerHTML =
        '<article class="discussion">' +
        (reviewHistory(general, threads, entry) ||
          '<p class="muted">등록된 리뷰 기록과 댓글이 없습니다.</p>') +
        "<small>최근 리뷰 50건과 일반 댓글 30건까지 표시합니다.</small></article>";
      for (const group of reading.querySelectorAll<HTMLDetailsElement>(
        ".historyThread",
      )) {
        group.ontoggle = () => {
          if (!group.open || group.childElementCount > 1) return;
          const thread = threads[Number(group.dataset.thread)];
          const add = document.createElement("button");
          add.textContent = "Codex에 담기";
          add.className = "mint";
          add.onclick = () => addReviews([thread]);
          group.append(add);
          group.insertAdjacentHTML("beforeend", threadBody(thread));
        };
      }
      return;
    }
    if (entry?.failed || entry?.loading) {
      reading.innerHTML =
        '<p class="pad">' +
        esc(entry.failed || "코드 대화 " + totalCount + "건 조회 중…") +
        "</p>";
      return;
    }
    const items = [...unresolved, ...threads.filter((t) => t.isResolved)];
    if (!items.length) {
      reading.innerHTML = '<p class="pad mint">코드 리뷰가 없습니다.</p>';
      return;
    }
    reading.innerHTML =
      '<div class="split"><div class="list inbox"><div class="reviewSelection"><input id="reviewSearch" aria-label="리뷰 검색" placeholder="파일, 리뷰어, 댓글 검색"><label class="reviewRow" title="검색 결과 밖의 미해결 리뷰도 포함합니다"><input class="pickPending" type="checkbox">미해결 전체 선택</label><button class="pickedReviews" hidden></button></div><div id="threads"></div></div><article class="discussion" id="detail"></article></div>';
    divider(
      scoped(".inbox"),
      "reviews",
      "리뷰 목록",
      panel.id === "prview" ? "⇧⌘B" : "",
    );
    const list = scoped("#threads"),
      detail = scoped("#detail");
    const picked = new Set<number>();
    const transfer = scoped(".pickedReviews");
    const pickPending = scoped(".pickPending") as HTMLInputElement;
    pickPending.parentElement!.hidden = !unresolved.length;
    pickPending.parentElement!.append(" (" + unresolved.length + "건)");
    pickPending.onchange = () => {
      unresolved.forEach((_, i) => {
        if (pickPending.checked) picked.add(i);
        else picked.delete(i);
      });
      for (const box of list.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]',
      ))
        box.checked = picked.has(Number(box.value));
      updatePicked();
    };
    function updatePicked() {
      const count = unresolved.filter((_, i) => picked.has(i)).length;
      pickPending.checked = count === unresolved.length;
      pickPending.indeterminate = count > 0 && !pickPending.checked;
      transfer.hidden = !picked.size;
      transfer.textContent = "선택 " + picked.size + "건 Codex에 담기";
    }
    function chosen() {
      return [...picked].map((i) => items[i]);
    }
    transfer.onclick = () => addReviews(chosen());
    list.onchange = (e) => {
      const input = e.target as HTMLInputElement;
      const i = Number(input.value);
      if (input.checked) picked.add(i);
      else picked.delete(i);
      updatePicked();
    };
    if (panel.id === "prview")
      list.ondragstart = (e) => {
        const row = (e.target as Element).closest<HTMLButtonElement>(
          "button[data-id]",
        );
        if (!row) return;
        const i = Number(row.dataset.id);
        const rows = picked.has(i) ? chosen() : [items[i]];
        dragReview(e, () => void addReviews(rows));
      };
    function show(i: number) {
      const t = items[i];
      list
        .querySelectorAll("button")
        .forEach((b) =>
          b.classList.toggle("active", Number(b.dataset.id) === i),
        );
      detail.innerHTML =
        '<div class="path">' +
        threadPath(t) +
        '<button class="reviewToChat mint">' +
        icon("MessageSquare") +
        " Codex에 담기</button></div>" +
        threadBody(t);
      detail.querySelector<HTMLButtonElement>(".reviewToChat")!.onclick = () =>
        addReviews([t]);
      replyBox(detail, p!, t, () => {
        filter(i);
      });
      detail.scrollTop = 0;
    }
    const search = scoped("#reviewSearch") as HTMLInputElement;
    let expanded = id === "all" || !unresolved.length;
    function filter(preferred?: number) {
      const term = search.value.trim().toLowerCase();
      const indices = items.flatMap((t, i) =>
        [
          t.path,
          ...t.comments.nodes.map((c) => c.author?.login + " " + c.body),
        ].some((s) => s.toLowerCase().includes(term))
          ? [i]
          : [],
      );
      function threadRow(i: number) {
        const t = items[i],
          c = t.comments.nodes[0];
        return (
          '<div class="reviewRow"><input type="checkbox" value="' +
          i +
          '" aria-label="' +
          esc(t.path + " 리뷰 " + (i + 1) + " 선택") +
          '" ' +
          (picked.has(i) ? "checked" : "") +
          '><button draggable="' +
          (panel.id === "prview") +
          '" data-id="' +
          i +
          '" title="' +
          esc(
            t.path + (panel.id === "prview" ? " · Codex 패널로 드래그" : ""),
          ) +
          '"><span class="ellipsis grow"><span class="threadTitle">' +
          threadStatus(t.isResolved) +
          '<b class="ellipsis">' +
          esc(basename(t.path)) +
          '</b></span><small class="threadMeta"><span class="ellipsis grow">' +
          esc(c?.author?.login) +
          "</span>답글 " +
          Math.max(0, t.comments.nodes.length - 1) +
          reviewTime(c, true) +
          '</small><span class="snippet">' +
          esc(c?.body.replace(/[*`#]/g, "").slice(0, 120)) +
          "</span></span></button></div>"
        );
      }
      const pendingRows = indices.filter((i) => !items[i].isResolved);
      const resolvedRows = indices.filter((i) => items[i].isResolved);
      const reveal =
        term ||
        expanded ||
        !pendingRows.length ||
        (preferred !== undefined && resolvedRows.includes(preferred));
      list.innerHTML =
        pendingRows.map(threadRow).join("") +
          (resolvedRows.length
            ? `<details class="resolvedGroup" ${reveal ? "open" : ""}><summary>해결됨 ${resolvedRows.length}건</summary>${resolvedRows.map(threadRow).join("")}</details>`
            : "") || '<p class="muted">검색 결과 없음</p>';
      const group = list.querySelector("details");
      if (group)
        group.ontoggle = () => {
          if (!group.isConnected) return;
          if (!term) expanded = group.open;
          if (group.open) {
            if (!detail.childElementCount) show(resolvedRows[0]);
          } else if (group.querySelector(".active")) {
            if (pendingRows.length) show(pendingRows[0]);
            else {
              group.querySelector(".active")?.classList.remove("active");
              detail.replaceChildren();
            }
          }
        };
      if (indices.length)
        show(
          preferred !== undefined && indices.includes(preferred)
            ? preferred
            : indices[0],
        );
      else detail.innerHTML = "";
    }
    bind(list, (i) => show(+i));
    search.oninput = () => filter();
    filter();
  }
  bind(scoped("#prTabs"), tab);
  reading.onclick = (e) => {
    const link = (e.target as Element).closest<HTMLElement>("a,[data-url]");
    if (!link) return;
    e.preventDefault();
    if (link.dataset.url) {
      open(link.dataset.url);
      return;
    }
    const href = link.getAttribute("href");
    if (!href) return;
    const url = new URL(href, p.url);
    if (["https:", "http:"].includes(url.protocol))
      api("", "link", { text: url.href });
  };
  const preferred = selected.get(p.url);
  tab(
    preferred ||
      (entry?.loading
        ? "open"
        : unresolved.length
          ? "open"
          : totalCount
            ? "all"
            : "body"),
  );
  if (!preferred && entry?.loading) selected.delete(p.url);
}

type MyPR = Pick<
  PR,
  | "number"
  | "title"
  | "url"
  | "state"
  | "isDraft"
  | "id"
  | "headRefName"
  | "baseRefName"
  | "reviewDecision"
  | "updatedAt"
  | "latestReviews"
> & { repository: { nameWithOwner: string } };
type Page = {
  nodes: MyPR[];
  issueCount: number;
  pageInfo: { hasNextPage: boolean; endCursor: string };
};
const mine = $("#myPRs") as HTMLDialogElement;
$("#mine").innerHTML = icon("GitPullRequest") + " 내 PR";
$("#mine").onclick = () => {
  mine.innerHTML =
    '<header><b>내 PR</b><span class="grow"></span>' +
    btn("back", "목록", "ChevronLeft") +
    btn("close", "", "X", "", "닫기") +
    '</header><div class="column" id="mineList"><nav></nav><div class="scroll" id="mineRows"></div></div><div class="prview" id="mineDetail" hidden></div>';
  mine.showModal();
  const list = $("#mineList"),
    detail = $("#mineDetail"),
    back = mine.querySelector<HTMLElement>("[data-id=back]")!,
    nav = list.querySelector("nav")!,
    rows = $("#mineRows");
  back.hidden = true;
  let filter = "open",
    cursor = "",
    term = "",
    sequence = 0,
    total = 0,
    prs: MyPR[] = [];
  bind(mine.querySelector("header")!, (action) => {
    ++sequence;
    if (action === "close") return mine.close();
    detail.hidden = true;
    list.hidden = false;
    back.hidden = true;
  });
  function draw() {
    const visible = prs.flatMap((p, i) => {
      const repo = p.repository.nameWithOwner;
      if (
        ![p.title, repo, p.headRefName, "#" + p.number].some((x) =>
          x.toLowerCase().includes(term.toLowerCase()),
        )
      )
        return [];
      const [text, color] = decision(p);
      return [
        '<div class="row myrow"><button data-id="detail' +
          i +
          '" class="grow"><span class="ellipsis"><small class="ellipsis">' +
          esc(repo) +
          "　#" +
          p.number +
          " · " +
          p.updatedAt.slice(0, 10) +
          '</small><b class="ellipsis">' +
          esc(p.title) +
          '</b><code class="ellipsis">' +
          esc(p.headRefName + " → " + p.baseRefName) +
          '</code></span></button><span class="verdict ' +
          color +
          '">' +
          (color === "approved" ? icon("Check") : "") +
          esc([phase(p), text].filter(Boolean).join(" · ")) +
          "</span>" +
          btn("copy" + i, "링크 복사", "Copy") +
          btn("open" + i, "", "ArrowUpRight", "", "GitHub에서 PR 열기") +
          "</div>",
      ];
    });
    rows.innerHTML =
      (visible.join("") || '<p class="pad muted">표시할 PR이 없습니다.</p>') +
      (cursor
        ? btn("more", "더 보기 · " + prs.length + " / " + total, "ChevronDown")
        : "");
  }
  async function load(more = false) {
    const ticket = ++sequence;
    if (!more) {
      term = "";
      prs = [];
      cursor = "";
      rows.scrollTop = 0;
    }
    nav.innerHTML =
      [
        ["open", "열림"],
        ["merged", "병합됨"],
        ["closed", "닫힘"],
      ]
        .map(([key, name]) =>
          btn(key, name, undefined, key === filter ? "active" : ""),
        )
        .join("") +
      '<small></small><span class="grow"></span><input aria-label="내 PR 검색" placeholder="레포, 제목, 브랜치, 번호 검색">' +
      btn("refresh", "", "RefreshCw", "", "새로고침");
    const search = nav.querySelector("input")!;
    search.value = term;
    search.oninput = () => {
      term = search.value;
      draw();
    };
    if (!more)
      rows.innerHTML =
        '<p class="pad muted">GitHub에서 내 PR을 불러오는 중…</p>';
    try {
      const page = await api<Page>("", "mine", { filter, after: cursor });
      if (ticket !== sequence) return;
      total = page.issueCount;
      prs.push(...page.nodes);
      nav.querySelector("small")!.textContent = total + "건";
      cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : "";
      draw();
    } catch (e) {
      if (ticket === sequence) rows.innerText = String(e);
    }
  }
  bind(nav, (id) => {
    if (id !== "refresh") filter = id;
    load();
  });
  bind(rows, async (id) => {
    if (id === "more") return load(true);
    const p = prs[+id.replace(/\D/g, "")];
    if (id.startsWith("copy"))
      return copyPR(p.url, rows.querySelector('[data-id="' + id + '"]')!);
    if (id.startsWith("open")) return open(p.url);
    async function show() {
      const ticket = ++sequence;
      list.hidden = true;
      detail.hidden = false;
      back.hidden = false;
      detail.innerHTML = '<p class="pad">PR 조회 중…</p>';
      try {
        const pr = await api<PR>("", "prDetail", { id: p.id });
        if (ticket === sequence)
          renderDetail(detail, { pr, at: Date.now() }, false, show);
      } catch (e) {
        if (ticket === sequence) detail.innerText = String(e);
      }
    }
    await show();
  });
  mine.onclose = () => {
    ++sequence;
    mine.replaceChildren();
  };
  load();
};
