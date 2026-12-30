import "./style.css";
import { fileIcon, folderIcon } from "./material";
import { picker } from "./picker";
import {
  $,
  api,
  ask,
  basename,
  bind,
  btn,
  copy,
  divider,
  esc,
  icon,
  input,
  toast,
  type Repo,
  type Task,
} from "./ui";
import { inUse, initShell, install, start, switchShell } from "./terminal";
import { basicSetup } from "codemirror";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { language } from "./colors";
import { tree } from "./tree";
import {
  sidebarPRs,
  clearStatuses,
  trimReviews,
  pullBase,
  selectPR,
  refreshPR,
  render,
} from "./pr";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { MergeView, unifiedMergeView } from "@codemirror/merge";
import DOMPurify from "dompurify";
import { marked } from "marked";
const work = $("#work"),
  tasks = $("#tasks"),
  nav = $("#nav");
const foldTasks = divider($("aside"), "tasks", "업무 사이드바", "⌘B");
const modes = ["overview", "changes", "files", "history", "pr"] as const;
type Mode = (typeof modes)[number];
type Change = {
  r: Repo;
  file: string;
  code: string;
  kind: string;
  stamp: string;
  end?: string;
};
type Status = {
  head?: string;
  branch: string;
  sync: string;
  changes: Change[];
  error?: string;
};
const states = new Map<string, Status>();
let all: Task[] = [],
  task: Task,
  r: Repo,
  mode: Mode = "overview",
  generation = 0;
let view: EditorView | MergeView | undefined;
const empty = { branch: "", sync: "", changes: [] };
const state = (repo: Repo): Status => states.get(repo.dir) || empty;
const changes = () => task.repos.flatMap((x) => state(x).changes);
let allWorktrees = false;
const short = (t: Task) =>
  localStorage["taskName:" + t.dir] ||
  t.title
    .replace(/-20\d{6}-[\da-f]{6}$/, "")
    .replace(
      /^([a-zA-Z]+\d*)-(\d+)-/,
      (_, key, id) => key.toUpperCase() + "-" + id + " · ",
    );
const unseen = new Set<string>();
function side() {
  const q = input("#filter").value.toLowerCase();
  tasks.innerHTML = all
    .map((t, i) => {
      if (
        !(short(t) + t.title + t.dir + t.repos.map((x) => x.name).join(""))
          .toLowerCase()
          .includes(q)
      )
        return "";
      return (
        btn(
          "t" + i,
          short(t),
          task === t ? "FolderOpen" : "Folder",
          "task " + (task === t ? "mint" : ""),
          t.dir,
        ) +
        (task === t
          ? t.repos
              .map((x, j) =>
                btn(
                  "r" + j,
                  x.name +
                    (state(x).changes.length
                      ? " · " + state(x).changes.length
                      : ""),
                  x.linked ? "ArrowUpRight" : "GitBranch",
                  "repo " +
                    (x === r ? "active" : unseen.has(x.dir) ? "unseen" : ""),
                  x.dir + (unseen.has(x.dir) ? " · 마지막 확인 후 변경됨" : ""),
                ),
              )
              .join("")
          : "")
      );
    })
    .join("");
  sidebarPRs(
    (task?.repos || []).map((repo, i) => ({
      row: tasks.querySelector<HTMLElement>('[data-id="r' + i + '"]')!,
      dir: repo.dir,
      branch: state(repo).branch,
      active: repo === r,
    })),
  );
  $("#count").innerText = all.length + "개 업무";
}
input("#filter").oninput = side;
$("#refresh").innerHTML = icon("RefreshCw");
function chrome() {
  side();
  const s = state(r);
  $("#top").innerHTML =
    '<b class="ellipsis">' +
    esc(r.name) +
    "</b>" +
    icon("GitBranch") +
    '<code class="ellipsis" title="' +
    esc(s.branch) +
    '">' +
    esc(s.branch || "…") +
    '</code><span class="warn">' +
    esc(s.sync) +
    '</span><span class="grow"></span>' +
    '<span id="prbadge"></span>' +
    btn("path", "", "Copy", "", "워크트리 경로 복사") +
    btn("terminal", "터미널", "Terminal");
  nav.innerHTML =
    btn(
      "overview",
      "업무",
      "PanelsTopLeft",
      mode === "overview" ? "active" : "",
    ) +
    btn(
      "changes",
      ("변경 " + ((allWorktrees ? changes() : s.changes).length || "")).trim(),
      "GitCompare",
      mode === "changes" ? "active" : "",
    ) +
    btn("files", "파일", "Files", mode === "files" ? "active" : "") +
    btn("history", "커밋 이력", "History", mode === "history" ? "active" : "") +
    btn("pr", "PR 리뷰", "MessageSquare", mode === "pr" ? "active" : "") +
    '<span class="grow"></span>' +
    (s.branch === "develop" ? "" : btn("develop", "develop 병합", "GitMerge")) +
    btn(
      "developPush",
      "develop 푸시",
      "ArrowUpRight",
      "",
      "로컬 develop의 미푸시 커밋 확인",
    ) +
    ["fetch", "pull", "push", "commit"]
      .map((id) =>
        btn(
          id,
          id === "commit" ? "커밋" : id[0].toUpperCase() + id.slice(1),
          undefined,
          id === "commit" ? "primary" : "",
        ),
      )
      .join("");
  modes.forEach((id, i) => {
    const button = nav.querySelector<HTMLButtonElement>(
      '[data-id="' + id + '"]',
    )!;
    button.title += "  ⌘" + (i + 1);
  });
  selectPR(r, s.branch);
  $("#status").innerHTML =
    '<span class="ellipsis">' +
    esc(r.dir.replace(/^.*CurrentTasks\//, "")) +
    '</span><span class="grow"></span>' +
    esc(r.version ? "Node " + r.version.trim() : "기본 Node") +
    "　" +
    (r.installed ? "node_modules ✓" : "미설치");
}
const refreshed = new Map<string, number>();
async function refreshOthers(t: Task, token: number) {
  for (const other of t.repos) {
    if (token !== generation || document.hidden) return;
    if (
      other.dir === r.dir ||
      statusRequests.has(other.dir) ||
      Date.now() - (refreshed.get(other.dir) || 0) < 15000
    )
      continue;
    const before = state(other);
    const marked = unseen.has(other.dir);
    await status(other);
    const after = state(other);
    if (
      token === generation &&
      (before.branch !== after.branch ||
        before.changes.length !== after.changes.length ||
        marked !== unseen.has(other.dir))
    )
      side();
  }
}
const statusRequests = new Map<string, symbol>();
async function status(repo: Repo) {
  const request = Symbol();
  statusRequests.set(repo.dir, request);
  try {
    const data = await api<Status>(repo.dir, "status");
    if (statusRequests.get(repo.dir) === request) {
      const previous = states.get(repo.dir);
      if (
        repo.dir !== r?.dir &&
        previous &&
        !previous.error &&
        statusChanged(previous, data, repo)
      )
        unseen.add(repo.dir);
      states.set(repo.dir, {
        ...data,
        changes: data.changes.map((c) => ({ ...c, r: repo })),
      });
      refreshed.set(repo.dir, Date.now());
    }
  } catch (e) {
    if (statusRequests.get(repo.dir) === request)
      states.set(repo.dir, { ...empty, error: String(e) });
  } finally {
    if (statusRequests.get(repo.dir) === request)
      statusRequests.delete(repo.dir);
  }
}
const menu = document.createElement("div");
menu.id = "folderMenu";
menu.hidden = true;
document.body.append(menu);
document.addEventListener(
  "pointerdown",
  (e) => {
    if (!menu.contains(e.target as Node)) menu.hidden = true;
  },
  true,
);
menu.addEventListener("focusout", (e) => {
  if (e.relatedTarget instanceof Node && !menu.contains(e.relatedTarget))
    menu.hidden = true;
});
menu.onkeydown = (e) => {
  if (e.key === "Escape") menu.hidden = true;
};
tasks.oncontextmenu = (e) => {
  const row = (e.target as HTMLElement).closest<HTMLButtonElement>(
    ".task,.repo",
  );
  if (!row) return;
  e.preventDefault();
  const index = Number(row.dataset.id!.slice(1));
  const folder = row.classList.contains("task") ? all[index] : undefined;
  const repo = folder ? undefined : task.repos[index];
  const dir = folder?.dir ?? repo?.dir;
  if (!dir) return;
  menu.innerHTML =
    btn("finder", "Finder에서 보기", "FolderOpen") +
    (folder ? btn("rename", "표시 이름 변경…", "FileText") : "") +
    (repo && !repo.linked
      ? '<button id="removeWorktree" data-id="remove">워크트리 삭제…</button>'
      : "");
  menu.hidden = false;
  menu.style.left =
    Math.max(0, Math.min(e.clientX, window.innerWidth - menu.offsetWidth - 8)) +
    "px";
  menu.style.top =
    Math.max(
      0,
      Math.min(e.clientY, window.innerHeight - menu.offsetHeight - 8),
    ) + "px";
  menu.querySelector("button")!.focus();
  bind(menu, async (id) => {
    menu.hidden = true;
    if (id === "finder") return api(dir, "finder");
    if (id === "rename" && folder) {
      const name = await ask(
        "업무 표시 이름 변경",
        "실제 폴더 경로는 유지됩니다. 비워 두면 원래 이름으로 돌아갑니다.",
        short(folder),
        "저장",
      );
      if (name === null) return;
      const key = "taskName:" + dir;
      if (name) localStorage[key] = name.replace(/\s+/g, " ");
      else localStorage.removeItem(key);
      side();
      if (
        folder.dir === task?.dir &&
        mode === "overview" &&
        work.querySelector("h1")
      )
        work.querySelector("h1")!.textContent = short(task);
      return;
    }
    if (id !== "remove" || !repo || repo.linked) return;
    if (dirty() || inUse(repo.dir))
      return toast(
        "편집 내용을 저장하고 이 워크트리의 터미널과 대기 작업을 종료하세요.",
      );
    toast("워크트리와 원격 커밋 확인 중…");
    const plan = await api<{
      dir: string;
      branch: string;
      head: string;
      ignored: string[];
    }>(repo.dir, "previewRemove");
    $("#toast").hidden = true;
    const preview = document.createElement("section");
    preview.className = "removePreview";
    const path = plan.dir;
    const split = path.lastIndexOf("/") + 1;
    preview.innerHTML = `
      <h4>${icon("Folder")}<strong>${esc(repo.name)}</strong></h4>
      <dl>
        <dt>브랜치</dt><dd>${icon("GitBranch")} <code>${esc(plan.branch)}</code></dd>
        <dt>마지막 커밋</dt><dd><code>${esc(plan.head.slice(0, 8))}</code></dd>
        <dt>폴더 위치</dt><dd><code class="removePath">${esc(path.slice(0, split))}<b>${esc(path.slice(split))}</b></code></dd>
      </dl>
      ${plan.ignored.length ? `<p>함께 삭제되는 항목 <small>${plan.ignored.length}개</small></p><ul>${plan.ignored.map((name) => `<li><code>${esc(name)}</code></li>`).join("")}</ul>` : ""}
      <p class="removeWarning">${icon("TriangleAlert")}<span><b>워크트리 폴더는 휴지통을 거치지 않고 영구 삭제됩니다.</b><br>원본 저장소와 브랜치, TASK.md는 그대로 유지됩니다.</span></p>`;
    if (
      (await ask(
        "워크트리를 삭제할까요?",
        preview,
        undefined,
        "워크트리 영구 삭제",
      )) === null
    )
      return;
    if (dirty() || inUse(repo.dir)) return toast("사용 중인 워크트리입니다.");
    await api(repo.dir, "removeWorktree", { plan: JSON.stringify(plan) });
    snapshots.delete(repo.dir);
    unseen.delete(repo.dir);
    for (const id of reviewedText.keys())
      if (id.startsWith("review:[" + JSON.stringify(repo.dir) + ","))
        reviewedText.delete(id);
    statusRequests.delete(repo.dir);
    states.delete(repo.dir);
    await scan(true);
    toast(repo.name + " 워크트리 삭제 완료");
  });
};

let scanning = false;
async function scan(force = false) {
  if (scanning) return;
  scanning = true;
  try {
    if (force) refreshed.clear();
    const found = await api<Task[]>("", "scan");
    if (!force && JSON.stringify(found) === JSON.stringify(all)) return;
    if (dirty()) return;
    if (!found.some((t) => t.repos.length)) {
      ++generation;
      release();
      all = found;
      side();
      switchShell();
      $("#top").innerHTML = nav.innerHTML = $("#status").innerHTML = "";
      if (task) task.repos = [];
      work.textContent =
        "CurrentTasks에서 TASK.md와 Git 폴더를 찾을 수 없습니다.";
      return;
    }
    all = found;
    const t =
      all.find(
        (x) => x.dir === (task?.dir || localStorage.task) && x.repos.length,
      ) || all.find((x) => x.repos.length)!;
    const repo =
      t.repos.find(
        (x) =>
          x.dir ===
          (task?.dir === t.dir ? r?.dir : localStorage["last" + t.dir]),
      ) || t.repos[0];
    const target = task ? mode : localStorage.mode;
    await go(t, repo, modes.includes(target) ? target : "overview");
  } finally {
    scanning = false;
  }
}
$("#refresh").onclick = () => {
  if (dirty()) return toast("수정한 파일을 먼저 저장하세요");
  clearStatuses();
  return Promise.all([scan(true), refreshPR()]);
};
bind(tasks, (id) => {
  if (id[0] === "t") {
    const t = all[+id.slice(1)];
    go(
      t,
      t.repos.find(
        (x) =>
          x.dir ===
          (task?.dir === t.dir ? r?.dir : localStorage["last" + t.dir]),
      ) || t.repos[0],
      "changes",
    );
  } else go(task, task.repos[+id.slice(1)], "changes");
});
function focusRepo(repo: Repo) {
  unseen.delete(repo.dir);
  if (r?.dir !== repo.dir) switchShell(repo);
  r = repo;
  localStorage["last" + task.dir] = r.dir;
  chrome();
}
async function go(t: Task, repo: Repo, m: Mode, fresh = false) {
  if (!repo) return toast("연결된 Git 폴더가 없습니다");
  if (
    dirty() &&
    (await ask("저장하지 않은 수정 사항을 버릴까요?", opened!.file)) === null
  )
    return;
  if (t.dir !== task?.dir || repo.dir !== r?.dir || m !== "changes")
    allWorktrees = false;
  const token = ++generation;
  release();
  task = t;
  mode = m;
  localStorage.task = t.dir;
  localStorage.mode = m;
  focusRepo(repo);
  work.innerHTML = '<div class="pad muted">불러오는 중…</div>';
  work.onclick = null;
  if (m === "overview" || allWorktrees)
    await Promise.all(
      t.repos.filter((x) => !fresh || x.dir !== repo.dir).map(status),
    );
  else if (!fresh) await status(repo);
  if (token !== generation) return;
  chrome();
  if (m !== "overview" && !allWorktrees) void refreshOthers(t, token);
  if (m === "overview") await overview(token);
  if (m === "files") await files(token);
  if (m === "changes") await review(token);
  if (m === "history") await historyView(token);
  if (m === "pr") {
    work.innerHTML = '<div id="prview"></div>';
    render();
  }
}
bind($("#top"), (id) => (id === "path" ? copy(r.dir) : start(r)));
bind(nav, (id) =>
  modes.includes(id as Mode) ? go(task, r, id as Mode) : gitAction(id, r),
);
function fileSummary(data: string) {
  const paths = data.split("\0").filter(Boolean);
  const rows = paths.map((row) => {
    const [add, del, ...parts] = row.split("\t");
    const file = parts.join("\t");
    return `<li>${fileIcon(file)}<span class="grow">${esc(file)}</span>${add === "-" ? "BIN" : counts(+add, +del)}</li>`;
  });
  return `<details><summary>변경 파일 ${paths.length}개</summary><ul>${rows.join("")}</ul></details>`;
}
function commitSummary(label: string, commits: string[]) {
  return `<details open><summary>${label} ${commits.length}개</summary><ul>${commits.map((c) => `<li><code>${esc(c.split(" ")[0])}</code>${esc(c.slice(c.indexOf(" ") + 1))}</li>`).join("")}</ul></details>`;
}
async function developDialog(repo: Repo, branch: string, onlyPush: boolean) {
  toast("원격 develop과 변경 내용 확인 중…");
  const { details, ...plan } = await api<{
    source: string;
    upstream: string;
    local: string | null;
    target: string;
    branch: string;
    details: {
      incoming: string[];
      existing: string[];
      mergeCommit: boolean;
      changes: string;
      outgoing: string;
    };
  }>(repo.dir, onlyPush ? "previewDevelopPush" : "previewDevelop", { branch });
  if (repo !== r || dirty()) return;
  $("#toast").hidden = true;
  const { incoming, existing, mergeCommit, changes, outgoing } = details;
  const total = incoming.length + existing.length + Number(mergeCommit);
  if (!onlyPush && !incoming.length) {
    if (existing.length) return developDialog(repo, branch, true);
    return toast("이미 origin/develop에 반영된 브랜치입니다.");
  }
  const detail = document.createElement("section");
  detail.className = "mergePreview";
  const sha = (hash: string) => `<code>${esc(hash.slice(0, 8))}</code>`;
  const folder =
    plan.target === repo.dir
      ? "현재 폴더를 develop으로 전환"
      : "기존 develop 워크트리 사용";
  const sync =
    plan.local === plan.upstream
      ? "현재 원격과 동일 · 병합 직전 최신화"
      : "병합 직전 최신화";
  const destination = onlyPush ? "origin/develop" : "develop";
  const from = onlyPush ? "로컬 develop" : "origin/" + branch;
  const head = onlyPush ? plan.local! : plan.source;
  const local = plan.local ? sha(plan.local) : "새로 생성";
  detail.innerHTML = `<dl>
    <dt>${icon(onlyPush ? "ArrowUpRight" : "GitBranch")} 원본</dt><dd>${esc(from)}</dd><dd>${sha(head)}</dd>
    <dt>${icon("GitMerge")} 대상</dt><dd><strong>${destination}</strong></dd><dd>${onlyPush ? sha(plan.upstream) : local}</dd>
  </dl>
  ${
    onlyPush
      ? ""
      : `<p class="mergeHint">origin/develop ${sha(plan.upstream)} · ${sync}</p>
  <p class="mergeHint">${folder} · <code>${esc(plan.target)}</code></p>
  ${commitSummary("병합할 커밋", incoming)}${fileSummary(changes)}`
  }
  ${existing.length ? commitSummary(onlyPush ? "푸시할 커밋" : "기존 develop 미푸시 커밋", existing) : ""}
  ${onlyPush ? "" : `<label class="pushChoice"><input type="checkbox" id="includePush">병합 후 origin/develop에 푸시</label>`}
  <section class="pushSummary" ${onlyPush ? "" : "hidden"}>
  <p>origin/develop으로 <strong>커밋 ${total}개</strong>를 푸시합니다.</p>
  ${mergeCommit ? "<small>새 병합 커밋 1개가 포함됩니다.</small>" : ""}
  ${existing.length && !onlyPush ? `<p class="warn">기존 미푸시 커밋 ${existing.length}개도 함께 올라갑니다.</p>` : ""}
  ${onlyPush || existing.length ? fileSummary(outgoing) : "<small>푸시할 파일은 위 병합 변경과 같습니다.</small>"}
  </section>`;
  const push = detail.querySelector<HTMLInputElement>("#includePush");
  const mergeLabel = "로컬에만 병합";
  if (push)
    push.onchange = () => {
      detail.querySelector<HTMLElement>(".pushSummary")!.hidden = !push.checked;
      $("#ask button.primary").textContent = push.checked
        ? "병합 후 푸시"
        : mergeLabel;
      if (push.checked) push.scrollIntoView({ block: "center" });
    };
  const title = onlyPush ? "develop 푸시" : "develop 병합";
  if (
    (await ask(
      title + " · " + repo.name,
      detail,
      undefined,
      onlyPush ? "origin/develop에 푸시" : mergeLabel,
    )) === null ||
    dirty() ||
    r !== repo
  )
    return;
  toast(push?.checked ? "develop 병합 후 푸시 중…" : title + " 진행 중…");
  try {
    toast(
      await api(repo.dir, onlyPush ? "pushDevelop" : "mergeDevelop", {
        branch,
        plan: JSON.stringify(plan),
        push: push?.checked ? "yes" : "no",
      }),
    );
  } finally {
    if (!dirty() && task.repos.includes(repo)) await go(task, r, mode);
  }
}
async function restoreChanges(repo: Repo, one?: Change) {
  const token = generation;
  const { branch, head, changes } = state(repo);
  const items = changes.filter((c) => !one || c.file === one.file);
  const preview = document.createElement("section");
  preview.className = "removePreview restorePreview";
  const stageCount = items.filter((c) => c.kind === "staged").length;
  const newCount = items.filter((c) => c.code === "?").length;
  const option = (id: string, label: string, count: number) =>
    !one && count
      ? '<label><input type="checkbox" id="' +
        id +
        '"> ' +
        label +
        " " +
        count +
        "개 포함</label>"
      : "";
  preview.innerHTML =
    "<h4>" +
    icon("GitBranch") +
    esc(repo.name) +
    " · <code>" +
    esc(branch) +
    "</code></h4>" +
    "<dl><dt>워크트리</dt><dd><code>" +
    esc(repo.dir) +
    '</code></dd><dt>복원 기준</dt><dd id="restoreBase"></dd></dl>' +
    option("includeStaged", "스테이징한 파일", stageCount) +
    option("includeNew", "추적하지 않는 새 파일", newCount) +
    '<p></p><ul></ul><div class="removeWarning">' +
    icon("TriangleAlert") +
    "<span></span></div>";
  const selected = (id: string) =>
    !!preview.querySelector<HTMLInputElement>("#" + id)?.checked;
  function plan() {
    const staged = one ? one.kind === "staged" : selected("includeStaged");
    const untracked = one ? one.code === "?" : selected("includeNew");
    return {
      branch,
      head,
      file: one?.file || "",
      staged,
      untracked,
      changes: items.map(({ file, code, kind, stamp }) => ({
        file,
        code,
        kind,
        stamp,
      })),
    };
  }
  function update() {
    const { staged, untracked } = plan();
    const targets = new Map<string, string>();
    for (const c of items) {
      if (
        (c.kind === "staged" && !staged) ||
        (c.code === "?" && !untracked) ||
        targets.has(c.file)
      )
        continue;
      const trash = c.code === "?" || (c.kind === "staged" && c.code === "A");
      targets.set(c.file, trash ? "휴지통" : c.code === "D" ? "복구" : "복원");
    }
    const onlyNew =
      targets.size > 0 && [...targets.values()].every((v) => v === "휴지통");
    preview.querySelector("#restoreBase")!.textContent = onlyNew
      ? "macOS 휴지통"
      : staged
        ? "마지막 커밋 · " + head?.slice(0, 8)
        : "스테이징된 버전 또는 마지막 커밋";
    preview.querySelector("p")!.textContent = targets.size
      ? "되돌릴 파일 " + targets.size + "개"
      : "포함할 파일을 선택하세요";
    preview.querySelector("ul")!.innerHTML = [...targets]
      .map(
        ([file, action]) =>
          "<li><small>" +
          action +
          "</small> <code>" +
          esc(file) +
          "</code></li>",
      )
      .join("");
    preview.querySelector(".removeWarning span")!.textContent =
      (staged
        ? "스테이징한 변경과 이후 수정이 함께 사라집니다. "
        : "스테이징한 내용은 유지됩니다. ") +
      (onlyNew
        ? "새 파일은 휴지통으로 옮깁니다."
        : "덮어쓴 수정 내용은 복구할 수 없습니다.");
    const ok = document.querySelector<HTMLButtonElement>(
      "#ask button.primary",
    )!;
    ok.disabled = !targets.size;
    ok.textContent = onlyNew ? "휴지통으로 이동" : targets.size + "개 되돌리기";
  }
  const answer = ask(
    one ? "이 파일을 되돌릴까요?" : "현재 워크트리의 변경을 되돌릴까요?",
    preview,
  );
  const ok = document.querySelector<HTMLButtonElement>("#ask button.primary")!;
  preview.onchange = update;
  update();
  $("#ask button[value=cancel]").focus();
  const confirmed = await answer;
  ok.disabled = false;
  if (confirmed === null || token !== generation) return;
  try {
    toast(await api(repo.dir, "restore", { plan: JSON.stringify(plan()) }));
  } finally {
    if (token === generation) await go(task, r, mode);
  }
}
async function gitAction(action: string, repo: Repo, file = "") {
  if (dirty()) return toast("먼저 파일을 저장하세요");
  const { branch, changes } = state(repo);
  if (action === "develop" || action === "developPush") {
    const button = nav.querySelector<HTMLButtonElement>(
      `[data-id="${action}"]`,
    )!;
    if (button.disabled) return;
    button.disabled = true;
    try {
      await developDialog(repo, branch, action === "developPush");
    } finally {
      button.disabled = false;
    }
    return;
  }
  let text = "";
  if (action === "commit") {
    const staged = changes.filter((c) => c.kind === "staged");
    if (!staged.length)
      return toast(repo.name + " · 스테이징한 파일이 없습니다");
    text =
      (await ask(
        "커밋 · " + branch,
        repo.dir + "\n\n" + staged.map((c) => c.file).join("\n"),
        "",
      )) || "";
    if (!text) return;
  } else if (
    action === "pull" ||
    action === "push" ||
    (action === "add" && /(^|\/)\.env|\.pem$|\.key$/.test(file))
  ) {
    if (
      (await ask(
        action + " · " + repo.name,
        branch +
          "\n" +
          (file ||
            (action === "push"
              ? "→ origin/" + branch
              : "upstream · fast-forward only")),
      )) === null
    )
      return;
  }
  const result = await api(repo.dir, action, { branch, file, text });
  toast(result || action + " 완료");
  if (task.repos.includes(repo)) await go(task, r, mode);
}
async function overview(token: number) {
  const md = await api(task.dir, "read", { file: "TASK.md" });
  if (token !== generation) return;
  work.innerHTML =
    "<article><h1>" +
    esc(short(task)) +
    "</h1>" +
    task.repos
      .map((x, i) => {
        const s = state(x);
        return (
          '<div class="row repoLine"><button data-id="open' +
          i +
          '" title="' +
          esc(x.dir) +
          '"><b>' +
          esc(x.name) +
          (x.linked ? " ↗" : "") +
          '</b><code class="ellipsis">' +
          esc(s.branch) +
          '</code></button><span class="' +
          (s.error || s.sync ? "warn" : "mint") +
          '">' +
          esc(
            s.error ||
              s.sync ||
              (s.changes.length ? s.changes.length + "건" : "Clean"),
          ) +
          "</span><small>" +
          esc(x.version?.trim()) +
          "</small>" +
          btn("npm" + i, x.installed ? "재설치" : "설치") +
          btn("dev" + i, "dev", "Play") +
          btn("term" + i, "", "Terminal", "", "터미널") +
          "</div>"
        );
      })
      .join("") +
    '<h2>TASK.md</h2><div class="notes">' +
    DOMPurify.sanitize(marked.parse(md, { async: false }), {
      ALLOWED_TAGS: [
        "p",
        "a",
        "h1",
        "h2",
        "h3",
        "ul",
        "ol",
        "li",
        "code",
        "pre",
        "strong",
        "em",
        "br",
        "blockquote",
        "hr",
      ],
      ALLOWED_ATTR: ["href"],
    }) +
    "</div></article>";
  work.querySelectorAll("a").forEach((link) => {
    link.onclick = (e) => {
      e.preventDefault();
      const url = link.getAttribute("href") || "";
      if (/^https?:\/\//.test(url)) api(r.dir, "link", { text: url });
      else copy(url);
    };
  });
  bind(work, async (id) => {
    const repo = task.repos[+id.replace(/\D/g, "")];
    if (id.startsWith("open")) return go(task, repo, "changes");
    focusRepo(repo);
    if (id.startsWith("term")) return start(repo);
    if (id.startsWith("dev")) {
      if ((await ask("npm run dev", repo.dir)) !== null)
        await start(repo, "dev");
      return;
    }
    const cmd = await ask(
      "설치 명령 선택",
      repo.name + " · ci 또는 install 입력",
      "ci",
    );
    if (cmd === "ci" || cmd === "install") install(repo, cmd);
  });
}
function extensions(file: string) {
  return [basicSetup, oneDark, language(file), picker];
}
function panel() {
  work.innerHTML =
    '<div class="split"><div class="list"></div><div class="column"><div class="tabs"></div><div class="editor"></div></div></div>';
  divider($("#work .list"), mode, "목록", "⇧⌘B");
}
function rememberLine() {
  if (opened)
    localStorage["line" + opened.dir + opened.file] =
      opened.editor.state.doc.lineAt(
        opened.editor.state.selection.main.head,
      ).number;
}
function release() {
  rememberLine();
  view?.destroy();
  view = undefined;
  opened = undefined;
}
function textOf(v: EditorView) {
  return v.state.sliceDoc();
}
type Opened = {
  file: string;
  original: string;
  editor: EditorView;
  dir: string;
};
let opened: Opened | undefined;
function dirty() {
  return opened && opened.original !== textOf(opened.editor);
}
let fileRequest = 0;
async function files(token: number) {
  panel();
  const names = (await api(r.dir, "files")).split("\0").filter(Boolean).sort();
  if (token !== generation) return;
  const tabs: string[] = JSON.parse(
    localStorage["tabs" + r.dir] || "[]",
  ).filter((x: string) => names.includes(x));
  $(".list").innerHTML =
    '<input id="find" placeholder="파일 찾기 ⌘ P" aria-label="파일 검색"><input id="grep" placeholder="내용 검색 ⌘ ⇧ F ↵" aria-label="내용 검색"><div id="results"></div>';

  function list(rows: { file: string; line?: number; label?: string }[]) {
    const root = $("#results");
    if (!input("#find").value && !input("#grep").value) {
      const folders = [...new Set(rows.map((x) => x.file.split("/")[0]))];
      root.innerHTML = folders
        .map((dir) =>
          rows.some((x) => x.file.startsWith(dir + "/"))
            ? "<details><summary>" +
              folderIcon(dir) +
              " " +
              esc(dir) +
              "</summary></details>"
            : '<button data-id="' +
              rows.findIndex((x) => x.file === dir) +
              '">' +
              fileIcon(dir) +
              esc(dir) +
              "</button>",
        )
        .join("");
      root.className = "tree";
      root.querySelectorAll("details").forEach((el) => {
        const dir = el.textContent!.trim();
        el.ontoggle = () => {
          if (el.open && el.childElementCount === 1)
            el.insertAdjacentHTML(
              "beforeend",
              tree(
                rows.flatMap(({ file }, i) =>
                  file.startsWith(dir + "/")
                    ? [
                        {
                          file: file.slice(dir.length + 1),
                          row: btn(
                            String(i),
                            basename(file),
                            "FileText",
                            "",
                            file,
                          ),
                        },
                      ]
                    : [],
                ),
              ),
            );
        };
      });
    } else
      root.innerHTML =
        rows
          .slice(0, 500)
          .map(
            ({ file, label }, i) =>
              '<button data-id="' +
              i +
              '">' +
              fileIcon(file) +
              '<span class="ellipsis">' +
              esc(basename(file)) +
              '<small class="ellipsis">' +
              esc(label || file) +
              "</small></span></button>",
          )
          .join("") || "<p>검색 결과 없음</p>";
    bind(root, (id) => open(rows[+id].file, rows[+id].line));
  }
  input("#find").oninput = () => {
    input("#grep").value = "";
    list(
      names
        .filter((x) =>
          x.toLowerCase().includes(input("#find").value.toLowerCase()),
        )
        .map((file) => ({ file })),
    );
  };
  input("#find").onkeydown = (e) => {
    if (e.key === "Enter") $("#results button")?.click();
  };
  input("#grep").onkeydown = async (e) => {
    if (e.key === "Enter" && input("#grep").value) {
      input("#find").value = "";
      const found = await api(r.dir, "search", { query: input("#grep").value });
      if (token !== generation) return;
      list(
        found.split("\n").flatMap((l) => {
          const m = l.match(/^\.\/(.*?):(\d+):(.*)$/);
          return m
            ? [{ file: m[1], line: +m[2], label: m[2] + " · " + m[3] }]
            : [];
        }),
      );
    }
  };
  list(names.map((file) => ({ file })));
  async function open(file: string, line?: number) {
    if (dirty())
      return toast("먼저 저장하거나 다른 화면에서 변경을 취소하세요");
    const req = ++fileRequest;
    const original = await api(r.dir, "read", { file });
    if (
      token !== generation ||
      req !== fileRequest ||
      (dirty() && opened?.file !== file)
    )
      return;
    release();
    if (!tabs.includes(file)) tabs.push(file);
    localStorage["tabs" + r.dir] = JSON.stringify(tabs);
    localStorage["open" + r.dir] = file;
    $(".tabs").innerHTML =
      tabs
        .map((x, i) =>
          btn("f" + i, basename(x), "FileText", file === x ? "active" : "", x),
        )
        .join("") +
      btn("close", "", "X", "", "탭 닫기") +
      '<span class="grow"></span>' +
      btn("copy", "", "Copy", "", "위치와 선택 코드 복사") +
      btn("save", "저장");
    $(".tabs .active").scrollIntoView({ block: "nearest" });
    const editor = new EditorView({
      doc: original,
      parent: $(".editor"),
      extensions: [
        ...extensions(file),
        EditorState.lineSeparator.of(original.includes("\r\n") ? "\r\n" : "\n"),
        EditorView.updateListener.of((u) => {
          if (u.docChanged)
            $(".tabs .active").classList.toggle("warn", !!dirty());
        }),
      ],
    });
    view = editor;
    opened = { editor, original, file, dir: r.dir };
    const n = line || +localStorage["line" + r.dir + file] || 1;
    const pos = editor.state.doc.line(Math.min(n, editor.state.doc.lines)).from;
    editor.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: "center" }),
    });
    bind($(".tabs"), async (id) => {
      if (id === "save") return save();
      if (id === "close") {
        if (dirty()) return toast("먼저 저장하세요");
        tabs.splice(tabs.indexOf(file), 1);
        localStorage["tabs" + r.dir] = JSON.stringify(tabs);
        release();
        $(".tabs").innerHTML = "";
        if (tabs.length) open(tabs.at(-1)!);
        return;
      }
      if (id === "copy") {
        const sel = editor.state.selection.main;
        return copy(
          file +
            ":" +
            editor.state.doc.lineAt(sel.from).number +
            "-" +
            editor.state.doc.lineAt(sel.to).number +
            "\n" +
            editor.state.sliceDoc(sel.from, sel.to),
        );
      }
      open(tabs[+id.slice(1)]);
    });
  }
  const last = localStorage["open" + r.dir];
  if (tabs.length) await open(tabs.includes(last) ? last : tabs[0]);
  else $(".tabs").innerText = "파일을 선택하세요";
}
async function save() {
  const doc = opened;
  if (!doc || !dirty()) return;
  const text = textOf(doc.editor);
  await api(doc.dir, "save", { before: doc.original, text, file: doc.file });
  doc.original = text;
  if (opened === doc) $(".tabs .active").classList.toggle("warn", !!dirty());
  toast("저장했습니다");
}
function drawDiff(file: string, left: string, right: string, split: boolean) {
  const ext = [
    ...extensions(file),
    EditorView.lineWrapping,
    EditorState.readOnly.of(true),
  ];
  const parent = $(".editor");
  view = split
    ? new MergeView({
        a: { doc: left, extensions: ext },
        b: { doc: right, extensions: ext },
        parent,
        collapseUnchanged: { margin: 5, minSize: 12 },
      })
    : new EditorView({
        doc: right,
        parent,
        extensions: [
          ...ext,
          unifiedMergeView({
            original: left,
            mergeControls: false,
            collapseUnchanged: { margin: 5, minSize: 12 },
          }),
        ],
      });
}
type CommitFile = {
  file: string;
  old: string;
  new: string;
  code: string;
  add: string;
  del: string;
};
function counts(add: number, del: number) {
  return (
    '<span class="delta"><span>+' +
    add +
    "</span> <span>−" +
    del +
    "</span></span>"
  );
}
async function historyView(token: number) {
  panel();
  const dir = r.dir;
  const [log, local] = await Promise.all([
    api(dir, "log"),
    api(dir, "unpushed").catch(() => ""),
  ]);
  if (token !== generation) return;
  const unpushed = new Set(local.split("\n"));
  const commits = log
    .trimEnd()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha, date, name, ...subject] = line.split("\t");
      return { sha, date, name, subject: subject.join(" ") };
    });
  const sidebar = $(".list");
  sidebar.classList.add("history");
  sidebar.innerHTML =
    '<div class="scroll" id="commits">' +
    commits
      .map(
        ({ sha, date, name, subject }, i) =>
          '<button data-id="' +
          i +
          '"><span>' +
          (unpushed.has(sha) ? '<span class="warn">↑ 미푸시 </span>' : "") +
          esc(subject) +
          "<small><code>" +
          sha.slice(0, 8) +
          "</code>　" +
          esc(name) +
          " · " +
          date +
          "</small></span></button>",
      )
      .join("") +
    '</div><div id="changed"></div>';
  const heading = document.createElement("div");
  heading.className = "commitTitle";
  $(".tabs").before(heading);
  let request = 0;
  async function show(index: number) {
    const ticket = ++request;
    const commit = commits[index];
    release();
    $(".editor").textContent = "";
    $(".tabs").textContent = "변경 파일 확인 중…";
    $("#changed").innerHTML = "";
    $("#commits")
      .querySelectorAll("button")
      .forEach((el, i) => el.classList.toggle("active", i === index));
    heading.innerHTML =
      '<strong class="ellipsis" title="' +
      esc(commit.subject) +
      '">' +
      esc(commit.subject) +
      '</strong><div class="row"><span class="muted ellipsis">' +
      esc(commit.name) +
      " · " +
      commit.date +
      "</span>" +
      btn("copy", commit.sha.slice(0, 8), "Copy") +
      '<span class="grow"></span><span id="totals"></span></div>';
    bind(heading, () => copy(commit.sha));
    const files = await api<CommitFile[]>(dir, "commitFiles", {
      base: commit.sha,
    });
    if (token !== generation || ticket !== request) return;
    if (!files.length) {
      $(".tabs").textContent = "첫 번째 부모와 비교한 변경 사항이 없습니다";
      return;
    }
    const total = (k: "add" | "del") =>
      files.reduce((n, f) => n + (Number(f[k]) || 0), 0);
    $("#totals").innerHTML =
      files.length + "개 파일　" + counts(total("add"), total("del"));
    $("#changed").innerHTML =
      '<input id="pathFilter" placeholder="변경 파일 찾기" aria-label="커밋 변경 파일 찾기"><div class="scroll" id="paths"></div>';
    let indices: number[] = [];
    const paths = $("#paths");
    function filter() {
      const term = input("#pathFilter").value.toLowerCase();
      const items = files.flatMap(({ file, code, add, del }, i) => {
        if (!file.toLowerCase().includes(term)) return [];
        const stats = add === "-" ? "BIN" : counts(+add, +del);
        return [
          {
            file,
            row: `<button data-id="${i}" title="${esc(file)}">${fileIcon(file)}<small>${esc(code)}</small><span class="ellipsis grow">${esc(basename(file))}</span>${stats}</button>`,
          },
        ];
      });
      paths.innerHTML = items.length
        ? tree(items)
        : '<p class="muted">검색 결과 없음</p>';
      indices = Array.from(paths.querySelectorAll("button"), (b) =>
        Number(b.dataset.id),
      );
    }
    async function select(i: number) {
      const file = files[i];
      if (!file) return;
      const id = ++request;
      release();
      const area = $(".editor");
      area.textContent = "";
      paths
        .querySelectorAll("button")
        .forEach((b) =>
          b.classList.toggle("active", Number(b.dataset.id) === i),
        );
      const active = paths.querySelector(".active");
      for (
        let folder = active?.closest("details");
        folder;
        folder = folder.parentElement?.closest("details")
      ) {
        folder.open = true;
      }
      active?.scrollIntoView({ block: "nearest" });
      const pos = indices.indexOf(i);
      const split = localStorage.split !== "0";
      $(".tabs").innerHTML =
        '<span class="ellipsis grow" title="' +
        esc(file.file) +
        '">' +
        esc(file.file) +
        "</span>" +
        btn("layout", split ? "인라인" : "좌우") +
        btn("prev", "", "ChevronLeft", "", "이전 파일") +
        (pos + 1) +
        " / " +
        indices.length +
        btn("next", "", "ChevronRight", "", "다음 파일");
      bind($(".tabs"), (action) => {
        if (action === "layout") {
          localStorage.split = split ? "0" : "1";
          return select(i);
        }
        select(
          indices[
            (pos + (action === "prev" ? -1 : 1) + indices.length) %
              indices.length
          ],
        );
      });
      if (file.add === "-") {
        area.innerHTML = '<p class="pad muted">바이너리 파일입니다.</p>';
        return;
      }
      if (file.old === file.new) {
        area.innerHTML =
          '<p class="pad muted">파일 내용은 동일합니다. 파일 모드가 변경되었습니다.</p>';
        return;
      }
      try {
        const [left, right] = await Promise.all(
          [file.old, file.new].map((base) => api(dir, "content", { base })),
        );
        if (token !== generation || id !== request) return;
        drawDiff(file.file, left, right, split);
      } catch (e) {
        if (token === generation && id === request) area.innerText = String(e);
      }
    }
    bind(paths, (i) => select(+i));
    input("#pathFilter").oninput = () => {
      filter();
      if (indices.length) select(indices[0]);
      else {
        ++request;
        release();
        $(".tabs").innerHTML = "";
        $(".editor").textContent = "";
      }
    };
    filter();
    const first = indices.find((i) =>
      /\.(tsx?|jsx?|astro|css|html|rs)$/.test(files[i].file),
    );
    await select(first ?? indices[0]);
  }
  bind($("#commits"), (i) => show(+i));
  if (commits.length) await show(0);
}
const snapshots = new Map<string, Map<string, string>>();
const key = (c: Change) => JSON.stringify([c.r.dir, c.kind, c.file]);
const reviewKey = (c: Change) =>
  "review:" +
  JSON.stringify([
    c.r.dir,
    state(c.r).branch,
    c.end ? "branch" : c.kind,
    c.file,
  ]);
const checked = (c: Change) => localStorage.getItem(reviewKey(c)) === c.stamp;
const stale = (c: Change) =>
  !!localStorage.getItem(reviewKey(c)) && !checked(c);
// Never write uncommitted source to persistent storage. Bound retained UTF-16 text to 8 MiB.
const reviewedText = new Map<string, string>();
function markReviewed(c: Change, right: string) {
  const id = reviewKey(c);
  reviewedText.delete(id);
  if (checked(c)) {
    localStorage.removeItem(id);
    return;
  }
  localStorage.setItem(id, c.stamp);
  if (c.kind !== "work") return;
  reviewedText.set(id, right);
  let size = 0;
  for (const [key, text] of [...reviewedText].reverse()) {
    size += text.length;
    if (size > 4 * 1024 * 1024) reviewedText.delete(key);
  }
}
function previousBlob(c: Change) {
  if (c.kind === "work") return;
  const oid = localStorage.getItem(reviewKey(c))?.split(" ")[3];
  return oid && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(oid) ? oid : undefined;
}
const notes = (dir: string): string[] =>
  JSON.parse(localStorage["notes:" + dir] || "[]");
async function pair(c: Change) {
  const { kind, code, r: repo, file } = c;
  const blob = (base: string) => api(repo.dir, "blob", { base, file });
  const old = async () => {
    if (code === "A" || code === "?") return "";
    if (kind === "work") return blob("");
    return blob(kind === "staged" ? "HEAD" : kind);
  };
  const current = async () => {
    if (code === "D") return "";
    if (kind === "work") return api(repo.dir, "read", { file });
    return blob(kind === "staged" ? "" : c.end || "HEAD");
  };
  return Promise.all([old(), current()]);
}
async function snapshot(repo: Repo) {
  const saved = new Map<string, string>();
  for (const c of state(repo).changes) {
    const [left, right] = await pair(c);
    saved.set(key(c), JSON.stringify([left, right]));
  }
  snapshots.set(repo.dir, saved);
  toast("현재 세션에 " + repo.name + " 검토 기준점을 저장했습니다");
}
async function review(token: number) {
  panel();
  const list = $(".list");
  const dir = r.dir;
  const { branch, changes: local } = state(r);
  const storageKey = ["base", dir, branch].join("\n");
  const lastBase = storageKey + "\ncomparison";
  const base = allWorktrees
    ? "@all"
    : (localStorage[storageKey] ?? (local.length ? "" : "@branch"));
  const committed = !!base && base !== "@all" && base !== "@review";
  const selectionKey = (repo: Repo) =>
    (committed ? "branchChange" : "change") + repo.dir;
  function choose(value: string) {
    if (value === base) return;
    allWorktrees = value === "@all";
    if (!allWorktrees) localStorage[storageKey] = value;
    if (value && value !== "@all" && value !== "@review")
      localStorage[lastBase] = value;
    return go(task, r, "changes");
  }
  list.classList.add("changePanel");
  list.innerHTML =
    '<div class="changeSwitch" role="group" aria-label="변경 범위">' +
    btn(
      "localChanges",
      "미커밋 " + local.length,
      undefined,
      !committed ? "active" : "",
    ) +
    btn("branchChanges", "브랜치 변경", undefined, committed ? "active" : "") +
    '</div><div class="scroll" id="changeFiles"></div>';
  const contents = $("#changeFiles");
  const toggle = $(".changeSwitch");
  for (const button of toggle.querySelectorAll("button"))
    button.setAttribute(
      "aria-pressed",
      String(button.classList.contains("active")),
    );
  bind(toggle, (id) =>
    choose(id === "localChanges" ? "" : localStorage[lastBase] || "@branch"),
  );
  const branches = committed
    ? (await api(dir, "branches")).split("\n").filter(Boolean)
    : [];
  if (token !== generation) return;
  contents.innerHTML =
    '<select aria-label="비교 기준" id="base">' +
    (committed
      ? '<option value="@branch">비교 기준 · 자동</option><optgroup label="기준 브랜치 직접 선택">' +
        branches.map((b) => "<option>" + esc(b) + "</option>").join("") +
        "</optgroup>"
      : '<option value="">현재 워크트리</option><option value="@all">업무 전체</option>' +
        (snapshots.has(dir)
          ? '<option value="@review">기준점 이후 · 현재 폴더</option>'
          : "")) +
    '</select><div id="changeRows"></div>';
  input("#base").value = base;
  input("#base").onchange = () => choose(input("#base").value);
  const changeRows = $("#changeRows");
  let seq = 0,
    rows: Change[] = [];
  const filterKey = "pending:" + storageKey + (committed ? "branch" : base);
  let pendingOnly = sessionStorage[filterKey] === "1";
  async function draw() {
    const ticket = ++seq;
    let comparison = "",
      failure = "";
    rows = base === "@all" ? changes() : state(r).changes;
    if (base === "@review") {
      const saved = snapshots.get(r.dir);
      if (!saved) {
        await choose("");
        return;
      }
      const updated: Change[] = [];
      for (const c of state(r).changes) {
        if (saved.get(key(c)) !== JSON.stringify(await pair(c)))
          updated.push(c);
      }
      rows = updated;
    } else if (committed) {
      $(".tabs").innerText = "브랜치 변경 확인 중…";
      const prBase = base === "@branch" ? await pullBase(dir, branch) : "";
      if (token !== generation || ticket !== seq) return;
      const range = await api<{
        start: string;
        end: string;
        base: string;
        files: string;
      }>(dir, "range", { base, prBase }).catch((e) => {
        failure = String(e) || "비교 기준을 다시 선택하세요";
        return null;
      });
      if (token !== generation || ticket !== seq) return;
      rows = [];
      if (range) {
        comparison =
          (prBase ? "PR 대상 · " : "") +
          range.base +
          " → HEAD · " +
          range.end.slice(0, 7);
        const fields = range.files.split("\0");
        for (let i = 0; i + 1 < fields.length; i += 2)
          rows.push({
            r,
            kind: range.start,
            end: range.end,
            file: fields[i + 1],
            code: fields[i].split(" ").pop()!,
            stamp: fields[i],
          });
      }
    }
    if (ticket !== seq || token !== generation) return;
    if (committed && !failure)
      $("button[data-id=branchChanges] span").textContent =
        "브랜치 변경 " + rows.length;
    const total = rows.length;
    const pendingRows = rows.filter((c) => !checked(c));
    if (pendingOnly) rows = pendingRows;
    const groups = new Map<string, { file: string; row: string }[]>();
    rows.forEach((c, i) => {
      const stage = ["work", "staged"].includes(c.kind),
        isStaged = c.kind === "staged";
      const group =
        c.r.name + (stage ? (isStaged ? " · Staged" : " · Changes") : "");
      if (!groups.has(group)) groups.set(group, []);
      const row =
        '<div class="row">' +
        btn(
          "f" + i,
          (stale(c) ? "재검토 · " : "") + c.code + "　" + basename(c.file),
          checked(c) ? "Check" : "FileText",
          "",
          c.file,
        ) +
        (stage
          ? btn(
              "u" + i,
              "",
              "Undo2",
              "undoFile",
              c.code === "?" ? "새 파일을 휴지통으로 이동" : "파일 되돌리기",
            )
          : "") +
        (stage
          ? btn(
              "g" + i,
              "",
              isStaged ? "Minus" : "Plus",
              "",
              isStaged ? "Unstage" : "Stage",
            )
          : "") +
        "</div>";
      groups.get(group)!.push({ file: c.file, row });
    });
    const count = notes(task.dir).length;
    changeRows.innerHTML =
      (committed && comparison
        ? '<p class="comparison ellipsis" title="' +
          esc(comparison) +
          '">' +
          esc(comparison) +
          "</p>"
        : "") +
      '<div class="reviewTools">' +
      (total
        ? btn(
            "pendingOnly",
            "미검토 " + pendingRows.length + "/" + total,
            "Check",
            pendingOnly ? "active" : "",
            "미검토만 보기",
          )
        : "") +
      '<span class="grow"></span>' +
      (committed
        ? ""
        : btn(
            "snap",
            "",
            "Camera",
            "",
            "기준점 저장 · 현재 폴더의 변경 상태 저장",
          ) +
          btn(
            "stage",
            "",
            "Terminal",
            "",
            "부분 Stage · 현재 폴더에서 git add -p",
          )) +
      btn("notes", String(count), "Copy", "", "리뷰 메모 복사") +
      (count
        ? btn("clearNotes", "", "X", "", "이 업무의 메모 모두 삭제")
        : "") +
      "</div>" +
      (!committed && local.length
        ? btn(
            "restoreAll",
            allWorktrees ? r.name + " 전체 되돌리기" : "전체 되돌리기",
            "Undo2",
            "undoAll",
            "현재 워크트리의 미커밋 변경 전체 되돌리기",
          )
        : "") +
      [...groups]
        .map(
          ([label, items]) =>
            "<h4>" + esc(label) + " · " + items.length + "</h4>" + tree(items),
        )
        .join("");
    changeRows
      .querySelector("[data-id=pendingOnly]")
      ?.setAttribute("aria-pressed", String(pendingOnly));
    if (rows.some((c) => c.r.dir === r.dir)) {
      const i = rows.findIndex(
        (c) => c.r.dir === r.dir && key(c) === localStorage[selectionKey(r)],
      );
      await show(i >= 0 ? i : rows.findIndex((c) => c.r.dir === r.dir));
    } else {
      release();
      $(".tabs").innerText =
        state(r).error ||
        failure ||
        (rows.length ? "왼쪽에서 다른 워크트리의 파일을 선택하세요" : "") ||
        (pendingOnly && total ? "모든 파일을 검토했습니다" : "") ||
        (committed
          ? "비교 기준 이후 변경된 파일이 없습니다"
          : "변경 사항이 없습니다");
    }
  }
  async function show(i: number, since = false) {
    const row = rows[i];
    const c = committed
      ? row
      : (state(row.r).changes.find(
          (item) => item.kind === row.kind && item.file === row.file,
        ) ?? row);
    const ticket = ++seq;
    if (token !== generation) return;
    if (c.r.dir !== r.dir) {
      if (!allWorktrees) return;
      focusRepo(c.r);
      localStorage[selectionKey(r)] = key(c);
      return go(task, r, "changes");
    }
    localStorage[selectionKey(r)] = key(c);
    const [original, right] = await pair(c);
    if (ticket !== seq || token !== generation) return;
    const saved = snapshots.get(r.dir)?.get(key(c));
    const prior = reviewedText.get(reviewKey(c));
    const blob = previousBlob(c);
    let left = base === "@review" && saved ? JSON.parse(saved)[1] : original;
    if (since) {
      try {
        if (prior !== undefined) left = prior;
        else if (blob) left = await api(c.r.dir, "content", { base: blob });
        else throw Error();
      } catch {
        since = false;
        toast("검토본을 찾지 못해 기존 비교를 표시합니다");
      }
      if (ticket !== seq || token !== generation) return;
    }
    release();
    const split = localStorage.split !== "0";
    list
      .querySelectorAll<HTMLButtonElement>('button[data-id^="f"]')
      .forEach((b) => b.classList.toggle("active", b.dataset.id === "f" + i));
    $(".tabs").innerHTML =
      '<span class="ellipsis grow" title="' +
      esc(c.file) +
      '">' +
      esc(c.file) +
      "</span>" +
      btn("layout", split ? "인라인" : "좌우") +
      btn("note", "", "MessageSquare", "", "선택한 줄에 메모") +
      (stale(c) ? '<span class="recheck">검토 후 변경됨</span>' : "") +
      (stale(c) && (prior !== undefined || blob)
        ? btn(
            "since",
            since ? "기존 비교로 돌아가기" : "마지막 검토 이후",
            undefined,
            since ? "active" : "",
          )
        : "") +
      btn("check", checked(c) ? "검토 취소" : "검토 완료", "Check") +
      btn("next", "", "ChevronRight", "", "다음 미검토 파일");
    drawDiff(c.file, left, right, split);
    bind($(".tabs"), async (id) => {
      if (id === "since") return show(i, !since);
      if (id === "layout") {
        localStorage.split = split ? "0" : "1";
        return show(i, since);
      }
      if (id === "note") {
        const v = view instanceof MergeView ? view.b : (view as EditorView);
        const where =
          r.name +
          " / " +
          c.file +
          ":" +
          v.state.doc.lineAt(v.state.selection.main.from).number;
        const target = task.dir;
        const msg = await ask("리뷰 메모", where, "");
        if (msg) {
          localStorage["notes:" + target] = JSON.stringify([
            ...notes(target),
            where + "\n- " + msg,
          ]);
          if (token === generation) {
            const tool = list.querySelector<HTMLElement>("[data-id=notes]")!;
            tool.querySelector("span")!.textContent = String(
              notes(target).length,
            );
            if (!tool.nextElementSibling)
              tool.insertAdjacentHTML(
                "afterend",
                btn("clearNotes", "", "X", "", "이 업무의 메모 모두 삭제"),
              );
          }
        }
      }
      if (id === "check") {
        markReviewed(c, right);
        return draw();
      }
      if (id === "next") {
        for (let j = 1; j <= rows.length; j++) {
          const n = (i + j) % rows.length;
          if (!checked(rows[n])) return show(n);
        }
        toast("검토 완료");
      }
    });
  }
  bind(contents, async (id) => {
    if (id === "pendingOnly") {
      pendingOnly = !pendingOnly;
      sessionStorage[filterKey] = pendingOnly ? "1" : "0";
      return draw();
    }
    if (id === "snap") {
      await snapshot(r);
      if (
        token === generation &&
        !input("#base").querySelector('option[value="@review"]')
      ) {
        input("#base").append(new Option("기준점 이후 · 현재 폴더", "@review"));
      }
      return;
    }
    if (id === "clearNotes") {
      const target = task.dir;
      if (
        notes(target).length &&
        (await ask("업무 메모를 모두 삭제할까요?", short(task))) !== null
      ) {
        localStorage.removeItem("notes:" + target);
        if (token === generation) return draw();
      }
      return;
    }
    if (id === "notes") {
      const entries = notes(task.dir);
      return entries.length
        ? copy(entries.join("\n\n"))
        : toast("작성한 메모가 없습니다");
    }
    if (id === "restoreAll") return restoreChanges(r);
    if (id === "stage") return start(r, "stage");
    const i = +id.slice(1),
      c = rows[i];
    if (id[0] === "u") return restoreChanges(c.r, c);
    if (id[0] === "f") return show(i);
    gitAction(c.kind === "staged" ? "unstage" : "add", c.r, c.file);
  });
  await draw();
}
// Background edits should not reset the scroll position of an unrelated diff.
function statusChanged(before: Status, after: Status, repo: Repo) {
  if (
    before.head !== after.head ||
    before.branch !== after.branch ||
    before.sync !== after.sync ||
    before.error !== after.error ||
    before.changes.length !== after.changes.length
  )
    return true;
  const selected = localStorage["change" + repo.dir];
  const snapshot =
    localStorage[["base", repo.dir, after.branch].join("\n")] === "@review";
  return before.changes.some((c, i) => {
    const next = after.changes[i];
    if (c.file !== next.file || c.kind !== next.kind || c.code !== next.code)
      return true;
    return (
      c.stamp !== next.stamp &&
      (repo.dir !== r?.dir ||
        snapshot ||
        selected === key(c) ||
        checked(c) ||
        checked(next))
    );
  });
}
let polling = false;
async function poll() {
  if (
    document.hidden ||
    polling ||
    !r ||
    !task.repos.length ||
    scanning ||
    $("#ask").hasAttribute("open")
  )
    return;
  polling = true;
  const token = generation;
  try {
    const before = state(r);
    await status(r);
    if (token !== generation) return;
    if (statusChanged(before, state(r), r)) {
      chrome();
      if (mode === "changes" || mode === "overview")
        return await go(task, r, mode, true);
    }
    if (opened) {
      const doc = opened;
      rememberLine();
      const disk = await api(doc.dir, "read", { file: doc.file });
      if (opened === doc && disk !== doc.original && !dirty()) {
        doc.original = disk;
        doc.editor.dispatch({
          changes: { from: 0, to: doc.editor.state.doc.length, insert: disk },
        });
      }
    }
  } finally {
    polling = false;
  }
}
window.addEventListener("keydown", async (e) => {
  if (!e.metaKey || !r || document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase();
  if (!e.altKey && k === "b") {
    e.preventDefault();
    if (!e.repeat)
      $(
        e.shiftKey ? "#work .divider button" : "aside + .divider button",
      )?.click();
    return;
  }
  if (!e.altKey && !e.shiftKey && /^[1-5]$/.test(k)) {
    e.preventDefault();
    const target = modes[Number(k) - 1];
    if (!e.repeat && mode !== target) await go(task, r, target);
    return;
  }
  if (k === "s") {
    e.preventDefault();
    save();
  }
  if (k === "k") {
    e.preventDefault();
    foldTasks(false);
    input("#filter").select();
  }
  if (k === "p" || (k === "f" && e.shiftKey)) {
    e.preventDefault();
    if (mode !== "files") await go(task, r, "files");
    if (mode !== "files") return;
    $("#work .list[hidden] + .divider button")?.click();
    input(k === "p" ? "#find" : "#grep")?.select();
  }
  if (k === "j") {
    e.preventDefault();
    $("#shells button").click();
  }
});
async function boot() {
  await getCurrentWindow().onCloseRequested(async (e) => {
    rememberLine();
    if (dirty()) {
      e.preventDefault();
      if ((await ask("저장하지 않고 닫을까요?", opened!.file)) !== null)
        await getCurrentWindow().destroy();
    }
  });
  await initShell(() => {
    trimReviews();
    reviewedText.clear();
  });
  await scan();
  setInterval(poll, 4000);
  setInterval(() => {
    if (document.hidden) return;
    const token = generation;
    void scan().then(() => {
      if (task && token === generation && mode !== "overview" && !allWorktrees)
        void refreshOthers(task, token);
    });
  }, 15000);
}
boot();
