import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import {
  $,
  ask,
  api,
  divider,
  icon,
  isSvg,
  previewSvg,
  toast,
  type Repo,
} from "./ui";
import { startChat } from "./terminal";

type Thread = { id: string; title: string; updated: number };
type History = {
  stamp: string;
  state: string;
  messages: { role: string; text: string }[];
};
type Live = Awaited<ReturnType<typeof startChat>> & {
  thread: string;
  tab: ChatTarget;
  alias?: string;
  attachments: Attachment[];
  loading?: boolean;
};
type Attachment = { name: string; url: string; size: number; image: boolean };
const panel = $("#chatPanel"),
  log = $("#chatLog"),
  host = $("#chatLive"),
  status = $("#chatActions small");
let choice = "";
let threads: Thread[] = [];
const draft = document.querySelector<HTMLTextAreaElement>(
  "#chatDraft textarea",
)!;
const fold = divider(panel, "chat", "Codex", "⌘⇧J", true);
const live = new Map<string, Live>();
const drafts = new Map<string, string>();
const selected = new Map<string, string>();
const labels: Record<string, string> = {
  running: "실행 중",
  done: "완료",
  waiting: "응답 대기",
  error: "오류",
  stopped: "중단",
  closed: "종료",
};
let repo: Repo | undefined,
  stamp = "",
  ticket = 0,
  starting = false;
$("#hideChat").innerHTML = icon("X");
$("#chatRefresh").innerHTML = icon("RefreshCw");
const current = () => live.get(choice);
const alias = (id: string) => localStorage["chatName:" + id];
$("#renameChat").innerHTML = icon("Pencil");
$("#renameChat").onclick = async () => {
  const liveSession = current();
  const id = liveSession ? liveSession.thread : choice;
  if (!liveSession && !id) return;
  const name = await ask(
    "대화 이름 변경",
    id
      ? "Workbench에서만 표시됩니다. 비우면 원래 제목으로 돌아갑니다."
      : "이 실행 탭에만 적용됩니다. Codex에 저장할 제목은 CLI에서 /rename으로 변경하세요.",
    liveSession?.alias || alias(id) || "",
    "저장",
  );
  if (name === null) return;
  if (id) {
    if (liveSession) liveSession.alias = undefined;
    if (name) localStorage["chatName:" + id] = name.replace(/\s+/g, " ");
    else localStorage.removeItem("chatName:" + id);
  } else if (liveSession) liveSession.alias = name;
  await refresh();
};
export type ChatTarget = { id: string; cwd: string; name?: string };
type Activity = ChatTarget & { state: string };
const tabs = new Map<string, ChatTarget>();
const listDialog = document.querySelector<HTMLDialogElement>("#chatPicker")!;
const search = document.querySelector<HTMLInputElement>("#chatSearch")!;
let activity: Activity[] = [];
let navigate: (target: ChatTarget) => void;
let recent: ChatTarget | undefined;
const external = () => recent?.id === choice && recent.cwd !== repo?.dir;
const draftKey = () => JSON.stringify([repo?.dir, choice]);
function liveKey(target: ChatTarget) {
  return [...live].find(
    ([, s]) => !s.done && s.r.dir === target.cwd && s.thread === target.id,
  )?.[0];
}
function title(t: ChatTarget) {
  const s = live.get(t.id);
  return (
    s?.alias || alias(s?.thread || t.id) || t.name || "대화 " + t.id.slice(-6)
  );
}
function tabState(t: ChatTarget) {
  const s = live.get(t.id);
  if (s?.done) return "closed";
  return (
    activity.find((x) => x.id === (s?.thread || t.id) && x.cwd === t.cwd)
      ?.state || (s ? "running" : "history")
  );
}
function updateTab(button: HTMLButtonElement, t: ChatTarget) {
  const state = tabState(t);
  const label = labels[state] || "기록";
  button.dataset.state = state;
  button.querySelector("span")!.textContent = title(t);
  button.querySelector("small")!.textContent =
    label + " · " + t.cwd.split("/").pop();
  button.title = title(t) + "\n" + t.cwd + " · " + label;
}
function cycleChat(step: number) {
  const items = [...tabs.values()];
  if (!items.length) return;
  const index = items.findIndex((t) => t.id === choice);
  const start = index < 0 && step < 0 ? 0 : index;
  navigate(items[(start + step + items.length) % items.length]);
}
function disposeFinished(key: string) {
  const s = live.get(key);
  if (!s?.done) return;
  live.delete(key);
  s.el.parentElement?.remove();
  s.x.dispose();
}
function closeTab(key: string) {
  const index = [...tabs.keys()].indexOf(key);
  if (!tabs.delete(key)) return;
  disposeFinished(key);
  for (const [dir, id] of selected) {
    if (id === key) selected.set(dir, "");
  }
  if (choice !== key) return renderTabs();
  const remaining = [...tabs.values()];
  const next = remaining[index] || remaining[index - 1];
  choice = "";
  recent = undefined;
  display();
  if (next) navigate(next);
}
function renderTabs() {
  const bar = $("#chatTabs");
  bar.replaceChildren();
  $("#prevChat").hidden = $("#nextChat").hidden = tabs.size < 2;
  $("#chatList").innerHTML = icon("Search") + (tabs.size || "");
  $("#chatList").title = "대화 찾기 · 열린 세션 " + tabs.size + "개";
  $("#chatList").setAttribute("aria-label", $("#chatList").title);
  for (const t of tabs.values()) {
    const tab = document.createElement("div");
    tab.className = "chatTab";
    const button = document.createElement("button");
    button.dataset.key = t.id;
    button.setAttribute("aria-pressed", String(t.id === choice));
    button.innerHTML =
      '<span class="ellipsis"></span><small class="ellipsis"></small>';
    updateTab(button, t);
    button.onclick = () => navigate(t);
    tab.append(button);
    const close = document.createElement("button");
    close.innerHTML = icon("X");
    const session = live.get(t.id);
    close.title =
      session && !session.done
        ? "탭 닫기 · Codex는 백그라운드에서 계속 실행"
        : "탭 닫기";
    close.setAttribute("aria-label", title(t) + " " + close.title);
    close.onclick = () => closeTab(t.id);
    tab.append(close);
    bar.append(tab);
  }
  bar
    .querySelector(".chatTab:has([aria-pressed=true])")
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
// CLI approval prompts may only appear in the terminal, not the rollout.
function needsInput(session: Live) {
  const buffer = session.x.buffer.active;
  const lines = Array.from(
    { length: Math.min(18, session.x.rows) },
    (_, i) =>
      buffer
        .getLine(buffer.baseY + session.x.rows - 1 - i)
        ?.translateToString(true)
        .trim() || "",
  )
    .reverse()
    .join(" ");
  return (
    /(?:enter to (?:confirm|submit)|press enter to continue)/i.test(lines) &&
    /(?:esc to (?:cancel|interrupt|go back)|yes, proceed|allow once|tab to (?:add|edit)|select an option)/i.test(
      lines,
    )
  );
}
export async function updateTabs(sessions: Activity[]) {
  await Promise.all(
    [...live.values()].map(async (s) => {
      if (s.done || s.thread || !sessions.some((t) => t.cwd === s.r.dir))
        return;
      const id = await invoke<string | null>("live_thread", { id: s.id }).catch(
        () => null,
      );
      if (!id || s.done) return;
      s.thread = id;
      const name = sessions.find((t) => t.id === id && t.cwd === s.r.dir)?.name;
      if (name) s.tab.name = name;
    }),
  );
  activity = [...sessions];
  for (const [key, s] of live) {
    if (s.done || !needsInput(s)) continue;
    const match = activity.find((t) => t.id === s.thread && t.cwd === s.r.dir);
    if (match) match.state = "waiting";
    else
      activity.push({
        id: key,
        cwd: s.r.dir,
        name: s.alias || s.el.title,
        state: "waiting",
      });
  }
  for (const button of $("#chatTabs").querySelectorAll<HTMLButtonElement>(
    "button[data-key]",
  )) {
    const t = tabs.get(button.dataset.key!);
    if (t) updateTab(button, t);
  }
  return activity.filter((t) => t.state === "waiting");
}
function renderChoices() {
  const box = $("#chatChoices");
  box.replaceChildren();
  const seen = new Set<string>();
  function group(name: string, items: ChatTarget[]) {
    const heading = document.createElement("h4");
    heading.textContent = name;
    for (const t of items) {
      if (
        seen.has(t.id) ||
        liveKey(t) ||
        !(title(t) + " " + t.cwd)
          .toLowerCase()
          .includes(search.value.toLowerCase().trim())
      )
        continue;
      seen.add(t.id);
      if (!heading.isConnected) box.append(heading);
      const row = document.createElement("button");
      row.className = "wide";
      if (t.id === choice) {
        row.classList.add("active");
        row.setAttribute("aria-current", "true");
      }
      const label = document.createElement("span");
      label.className = "ellipsis";
      label.textContent = title(t);
      const meta = document.createElement("small");
      meta.className = "ellipsis";
      meta.textContent =
        (labels[tabState(t)] || "기록") +
        " · " +
        t.cwd.replace(/^.*CurrentTasks\//, "") +
        " · " +
        t.id.slice(-6);
      row.append(label, meta);
      row.title = title(t) + "\n" + t.cwd;
      row.onclick = () => {
        listDialog.close();
        navigate(t);
      };
      box.append(row);
    }
  }
  group("열린 세션", [...tabs.values()]);
  group(
    "백그라운드 세션",
    [...live.values()].map((s) => s.tab),
  );
  group(
    "현재 폴더",
    threads.map((t) => ({ id: t.id, name: t.title, cwd: repo!.dir })),
  );
  group("최근 다른 작업", activity);
  if (!seen.size) box.textContent = "일치하는 대화가 없습니다.";
}
function expand(on: boolean) {
  if (panel.classList.contains("expanded") !== on) {
    void getCurrentWindow()
      .setSimpleFullscreen(on)
      .catch(() => toast("macOS 전체 화면을 전환하지 못했습니다."));
  }
  panel.classList.toggle("expanded", on);
  $(on ? "#chatPanel nav" : "#nav").after($("#waitingChats"));
  const b = $("#expandChat");
  b.innerHTML = icon(on ? "Minimize2" : "Maximize2");
  b.title = on ? "오른쪽 패널로 복귀" : "Codex 전체 화면";
  b.setAttribute("aria-label", b.title);
  b.setAttribute("aria-pressed", String(on));
  for (const node of document.querySelectorAll<HTMLElement>(
    "body > aside,body > main,body > .divider",
  ))
    node.inert = on;
  renderTabs();
}
export function initTabs(open: typeof navigate) {
  navigate = open;
  expand(false);
  $("#expandChat").onclick = () =>
    expand(!panel.classList.contains("expanded"));
  $("#prevChat").innerHTML = icon("ChevronLeft");
  $("#nextChat").innerHTML = icon("ChevronRight");
  $("#prevChat").onclick = () => cycleChat(-1);
  $("#nextChat").onclick = () => cycleChat(1);
  const bar = $("#chatTabs");
  bar.onwheel = (e) => {
    if (e.ctrlKey || e.deltaX || bar.scrollWidth <= bar.clientWidth) return;
    e.preventDefault();
    bar.scrollLeft += e.deltaY;
  };
  $("#chatList").onclick = () => {
    search.value = "";
    renderChoices();
    listDialog.showModal();
    search.focus();
    void refresh().then(renderChoices);
  };
  $("#closePicker").onclick = () => listDialog.close();
  search.oninput = renderChoices;
  search.onkeydown = (e) => {
    if (e.isComposing) return;
    const first = $("#chatChoices").querySelector("button");
    if (e.key === "Enter") first?.click();
    if (e.key === "ArrowDown") first?.focus();
  };
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        panel.hidden ||
        document.querySelector("dialog[open]") ||
        e.isComposing
      )
        return;
      if (
        e.key === "Escape" &&
        panel.classList.contains("expanded") &&
        !host.contains(e.target as Node)
      )
        expand(false);
      if (e.ctrlKey && e.key === "Tab" && tabs.size > 1) {
        e.preventDefault();
        e.stopPropagation();
        cycleChat(e.shiftKey ? -1 : 1);
      }
    },
    true,
  );
}
export function openRecent(s: ChatTarget) {
  const key = liveKey(s) || s.id;
  recent = tabs.get(key) || s;
  if (repo) selected.set(repo.dir, key);
  if (panel.hidden) fold(false);
  else void refresh();
}
function fit() {
  const s = current();
  if (s && s.el.clientWidth && s.el.clientHeight) s.fit.fit();
}
new ResizeObserver(fit).observe(host);

async function history() {
  const id = choice;
  if (!id || current() || panel.hidden || starting) return;
  const request = ++ticket;
  try {
    const result = await api<History | null>(
      repo?.dir || "",
      external() ? "recentChat" : "chat",
      { id, stamp },
    );
    if (request !== ticket || !result) return;
    const bottom =
      !stamp || log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    stamp = result.stamp;
    status.textContent =
      (external() ? "다른 폴더 · 읽기 전용 · " : "") +
      (labels[result.state] || "기록") +
      " · 최근 " +
      result.messages.length +
      "개 메시지";
    const blocks = result.messages.map((message) => {
      const block = document.createElement("div");
      const user = message.role === "user";
      block.className = user ? "question" : "answer";
      const name = document.createElement("b");
      name.textContent = user ? "나" : "Codex";
      block.append(name, message.text);
      return block;
    });
    log.replaceChildren(...blocks);
    if (!blocks.length)
      log.textContent = "최근 기록에 표시할 텍스트가 없습니다.";
    if (bottom) log.scrollTop = log.scrollHeight;
  } catch (e) {
    if (request === ticket) status.textContent = String(e);
  }
}
function display() {
  ++ticket;
  stamp = "";
  const s = current();
  if (repo) selected.set(repo.dir, choice);
  const t = threads.find((t) => t.id === choice);
  if (s) tabs.set(choice, s.tab);
  else if (choice)
    tabs.set(
      choice,
      recent?.id === choice
        ? recent
        : {
            id: choice,
            cwd: repo!.dir,
            name: t?.title || tabs.get(choice)?.name,
          },
    );
  draft.value = drafts.get(draftKey()) || "";
  renderTabs();
  for (const session of live.values()) session.el.hidden = session !== s;
  log.hidden = !!s;
  host.hidden = !s;
  $("#renameChat").toggleAttribute("disabled", !choice);
  showAttachments();
  $("#resumeChat").hidden = !!s || !choice || external();
  $("#chatRepo").textContent = external()
    ? recent!.cwd.split("/").pop()!
    : repo?.name || "작업 폴더 없음";
  $("#chatRepo").title = external() ? recent!.cwd : repo?.dir || "";
  $("#newChat").toggleAttribute("disabled", !repo || external());
  renderDraft();
  $("#resumeChat").textContent = "이어가기";
  status.textContent = "";
  if (s) {
    status.textContent = s.done
      ? "종료됨"
      : "한글은 아래 입력창에서 작성 · CLI 종료 /exit";
    if (s.done) {
      $("#resumeChat").hidden = false;
      $("#resumeChat").textContent = "탭 닫기";
    }
    fit();
    if (!panel.hidden && !s.done && !listDialog.open) {
      if (needsInput(s)) s.x.focus();
      else draft.focus();
    }
  } else {
    log.textContent = choice
      ? "대화 불러오는 중…"
      : "돋보기에서 대화를 다시 열거나 새 대화를 시작하세요.";
    void history();
  }
}
async function refresh() {
  if (panel.hidden || starting) return;
  const request = ++ticket;
  const dir = repo?.dir || "";
  const loaded = dir
    ? await api<Thread[]>(dir, "chatThreads").catch((e) => {
        if (request === ticket) toast(e);
        return [];
      })
    : [];
  if (request !== ticket) return;
  threads = loaded;
  const last = dir ? selected.get(dir) : recent?.id;
  const previous = draftKey();
  const unassigned = !choice;
  choice =
    last !== undefined &&
    (last === "" ||
      live.has(last) ||
      tabs.get(last)?.cwd === dir ||
      threads.some((t) => t.id === last) ||
      recent?.id === last)
      ? last
      : [...live].find(([, s]) => s.r.dir === dir && !s.done)?.[0] ||
        threads[0]?.id ||
        "";
  if (unassigned && choice && drafts.has(previous) && !drafts.has(draftKey())) {
    drafts.set(draftKey(), drafts.get(previous)!);
    drafts.delete(previous);
  }
  display();
}
let sending = false;
const picker = document.querySelector<HTMLInputElement>("#chatFiles")!;
const strip = $("#chatAttachments");
$("#attachFiles").innerHTML = icon("Paperclip");
$("#attachFiles").onclick = () => picker.click();
function showAttachments() {
  const s = current();
  strip.replaceChildren();
  strip.hidden = !s?.attachments.length;
  if (!s) return;
  for (const file of s.attachments) {
    const button = document.createElement("button");
    button.title = file.name + " 첨부 취소";
    button.setAttribute("aria-label", button.title);
    const svg = isSvg(file.name) || file.url.startsWith("data:image/svg+xml");
    const container = svg ? document.createElement("div") : button;
    if (svg) {
      container.className = "svgAttachment";
      const preview = document.createElement("button");
      preview.type = "button";
      preview.title = file.name + " 미리보기";
      preview.setAttribute("aria-label", preview.title);
      const thumb = new Image();
      thumb.alt = file.name;
      thumb.onerror = () => {
        preview.textContent = "미리보기 불가";
      };
      thumb.src = file.url.replace(
        /^data:[^,]*,/,
        "data:image/svg+xml;base64,",
      );
      preview.onclick = () => previewSvg(file.name, thumb.src);
      preview.append(thumb);
      container.append(preview, button);
    } else if (file.image) {
      const img = new Image();
      img.alt = file.name;
      img.src = file.url;
      button.append(img);
    } else {
      button.innerHTML = icon("FileText");
      const name = document.createElement("span");
      name.className = "ellipsis";
      name.textContent = file.name;
      const size = document.createElement("small");
      size.textContent =
        file.size >= 1024 * 1024
          ? (file.size / 1024 / 1024).toFixed(1) + " MB"
          : Math.ceil(file.size / 1024) + " KB";
      button.append(name, size);
    }
    button.append("×");
    button.onclick = () => {
      if (sending || s.loading) return;
      s.attachments = s.attachments.filter((i) => i !== file);
      showAttachments();
      renderDraft();
    };
    strip.append(container);
  }
}
function readAttachment(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(file.name + " 파일을 읽을 수 없습니다.");
    reader.onload = () => {
      const url = String(reader.result);
      const image = [
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
      ].includes(file.type);
      const item = { name: file.name, url, size: file.size, image };
      if (!image) return resolve(item);
      const img = new Image();
      img.onload = () => resolve(item);
      img.onerror = () => reject("이미지 형식을 확인하세요.");
      img.src = url;
    };
    reader.readAsDataURL(file);
  });
}
async function attach(files: File[]) {
  const s = current();
  if (!s || s.done)
    return toast("새 대화 또는 이어가기로 Codex를 먼저 열어주세요.");
  if (s.loading || sending) return toast("현재 첨부가 끝나면 다시 추가하세요.");
  if (!files.length) return;
  const all = [...s.attachments, ...files];
  if (
    all.length > 6 ||
    all.some((f) => f.size > 10 * 1024 * 1024) ||
    all.reduce((n, f) => n + f.size, 0) > 20 * 1024 * 1024
  )
    return toast(
      "파일 최대 6개 · 개별 10MB · 합계 20MB까지 첨부할 수 있습니다.",
    );
  s.loading = true;
  renderDraft();
  const before = s.attachments;
  try {
    const loaded = await Promise.all(files.map(readAttachment));
    if (!s.done && before === s.attachments) s.attachments.push(...loaded);
    if (current() === s) {
      showAttachments();
      draft.focus();
    }
  } catch (e) {
    toast(e);
  } finally {
    s.loading = false;
    renderDraft();
  }
}
picker.onchange = () => {
  void attach(Array.from(picker.files || []));
  picker.value = "";
};
panel.addEventListener(
  "paste",
  (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (!files.length) return;
    e.preventDefault();
    e.stopPropagation();
    void attach(files);
  },
  true,
);
const reviewType = "application/x-workbench-review";
let reviewDrop: (() => void) | undefined;
export function dragReview(e: DragEvent, add: () => void) {
  if (!e.dataTransfer) return;
  e.dataTransfer.setData(reviewType, "review");
  e.dataTransfer.effectAllowed = "copy";
  reviewDrop = add;
  if (panel.hidden) fold(false);
  panel.classList.add("reviewTarget");
  document.addEventListener("dragend", clearDrop, { once: true });
}
function clearDrop() {
  reviewDrop = undefined;
  panel.classList.remove("reviewTarget", "dropping");
}
panel.ondragover = (e) => {
  if (reviewDrop && e.dataTransfer?.types.includes(reviewType)) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    panel.classList.add("dropping");
    return;
  }
  if (!e.dataTransfer?.types.includes("Files")) return;
  e.preventDefault();
  panel.classList.add("dropping");
};
panel.ondragleave = (e) => {
  if (!panel.contains(e.relatedTarget as Node | null))
    panel.classList.remove("dropping");
};
panel.addEventListener(
  "drop",
  (e) => {
    panel.classList.remove("dropping");
    if (reviewDrop && e.dataTransfer?.types.includes(reviewType)) {
      e.preventDefault();
      e.stopPropagation();
      const add = reviewDrop;
      clearDrop();
      add();
      return;
    }
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    void attach(Array.from(e.dataTransfer.files));
  },
  true,
);
function renderDraft() {
  const session = current();
  const active = session && !session.done;
  $("#chatDraft").hidden = external() || (!active && !draft.value);
  const disabled =
    !active ||
    sending ||
    session.loading ||
    (!session.attachments.length && !draft.value.trim());
  $("#attachFiles").toggleAttribute(
    "disabled",
    !active || sending || !!session?.loading,
  );
  $("#pasteDraft").toggleAttribute("disabled", disabled);
  $("#sendDraft").toggleAttribute("disabled", disabled);
}
function updateDraft() {
  renderDraft();
  if (!repo) return;
  if (draft.value) drafts.set(draftKey(), draft.value);
  else drafts.delete(draftKey());
}
draft.oninput = updateDraft;
$("#clearDraft").onclick = () => {
  if (sending) return;
  const s = current();
  if (s) {
    s.attachments = [];
    showAttachments();
  }
  draft.value = "";
  updateDraft();
};
async function submitDraft(send: boolean) {
  const s = current();
  const value = draft.value;
  if (sending || !s || s.done || s.loading || s.r.dir !== repo?.dir) return;
  if (!s.x.modes.bracketedPasteMode)
    return toast("Codex 입력창이 준비된 뒤 다시 시도하세요.");
  // Keep composed text and Enter in one PTY write. Never let pasted control keys escape the paste.
  const body = value
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "")
    .replaceAll("\n", "\r");
  if (!body.trim() && !s.attachments.length) return;
  sending = true;
  renderDraft();
  try {
    const attachments = s.attachments.map(({ name, url }) => [name, url]);
    if (attachments.length) {
      const buffer = s.x.buffer.active;
      for (let row = 0; row < s.x.rows; row++) {
        if (
          /OpenAI Codex.*\bloading\b/i.test(
            buffer.getLine(buffer.baseY + row)?.translateToString(true) || "",
          )
        )
          return toast("Codex 로딩이 끝난 뒤 전송하세요.");
      }
    }
    await invoke(attachments.length ? "attachment_input" : "input", {
      id: s.id,
      ...(attachments.length ? { attachments } : {}),
      text: (body ? "\x1b[200~" + body + "\x1b[201~" : "") + (send ? "\r" : ""),
    });
    s.attachments = [];
    if (current() === s) showAttachments();
    if (current() !== s) {
      const key = JSON.stringify([s.r.dir, "live:" + s.id]);
      if (drafts.get(key) === value) drafts.delete(key);
      return;
    }
    if (draft.value !== value) return;
    draft.value = "";
    updateDraft();
    if (send) draft.focus();
    else s.x.focus();
  } catch (error) {
    toast(error);
  } finally {
    sending = false;
    renderDraft();
  }
}
draft.onkeydown = (e) => {
  if (
    e.key !== "Enter" ||
    e.isComposing ||
    e.keyCode === 229 ||
    e.shiftKey ||
    e.altKey ||
    e.repeat
  )
    return;
  e.preventDefault();
  void submitDraft(true);
};
$("#pasteDraft").onclick = () => submitDraft(false);
$("#sendDraft").onclick = () => submitDraft(true);
async function launch(id: string) {
  if (!repo || starting || external()) return;
  const target = repo;
  const title = id
    ? threads.find((t) => t.id === id)?.title || recent?.name || id
    : "새 대화";
  const previous = draftKey();
  const transfer = !current();
  ++ticket;
  starting = true;
  status.textContent = "Codex 시작 중…";
  const container = document.createElement("div");
  container.className = "chatInstance";
  host.append(container);
  try {
    const s = await startChat(target, container, id);
    const key = "live:" + s.id;
    s.el.title = id ? title : "새 대화 " + s.id;
    const tab = { id: key, cwd: target.dir, name: s.el.title };
    live.set(key, Object.assign(s, { thread: id, tab, attachments: [] }));
    s.el.hidden = true;
    if (id) tabs.delete(id);
    tabs.set(key, tab);
    if (transfer && drafts.has(previous)) {
      drafts.set(JSON.stringify([target.dir, key]), drafts.get(previous)!);
      drafts.delete(previous);
    }
    selected.set(target.dir, key);
    renderTabs();
    s.el.addEventListener("finished", () => {
      if (!tabs.has(key)) return disposeFinished(key);
      if (current() === s) display();
      else renderTabs();
    });
  } catch (e) {
    container.remove();
    toast(e);
  } finally {
    starting = false;
    await refresh();
  }
}
$("#newChat").onclick = () => launch("");
$("#resumeChat").onclick = () => {
  const s = current();
  if (!s) return launch(choice);
  if (s.done) closeTab(choice);
};

$("#chatRefresh").onclick = refresh;
$("#hideChat").onclick = () => fold(true);
export function toggleChat() {
  fold(!panel.hidden);
}
export function switchChat(next?: Repo) {
  ++ticket;
  recent = undefined;
  repo = next;
  choice = next ? selected.get(next.dir) || "" : "";
  threads = [];
  showAttachments();
  log.replaceChildren();
  host.hidden = true;
  log.hidden = false;
  $("#resumeChat").hidden = true;
  $("#chatRepo").textContent = next?.name || "작업 폴더 없음";
  $("#chatRepo").title = next?.dir || "";
  draft.value = next ? drafts.get(draftKey()) || "" : "";
  updateDraft();
  status.textContent = "";
  $("#newChat").toggleAttribute("disabled", !next);
  if (next) void refresh();
}
export function draftCode(dir: string, code: string) {
  if (dir !== repo?.dir) return toast("작업 폴더가 변경되었습니다.");
  if (external()) {
    choice = threads[0]?.id || "";
    display();
  }
  if (panel.hidden) fold(false);
  draft.value += (draft.value ? "\n\n" : "") + code;
  updateDraft();
  draft.focus();
  draft.setSelectionRange(0, 0);
}
new MutationObserver(() => {
  if (!panel.hidden) void refresh();
  else if (panel.classList.contains("expanded")) expand(false);
}).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
setInterval(() => {
  if (!document.hidden && !panel.hidden && !current() && !starting)
    void history();
}, 3000);
