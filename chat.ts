import { invoke } from "@tauri-apps/api/core";
import { $, ask, api, divider, icon, toast, type Repo } from "./ui";
import { startChat } from "./terminal";

type Thread = { id: string; title: string; updated: number };
type History = {
  stamp: string;
  state: string;
  messages: { role: string; text: string }[];
};
type Live = Awaited<ReturnType<typeof startChat>> & {
  thread: string;
  alias?: string;
  images: Picture[];
  loading?: boolean;
};
type Picture = { name: string; url: string; size: number };
const panel = $("#chatPanel"),
  log = $("#chatLog"),
  host = $("#chatLive"),
  status = $("#chatActions small");
const select = document.querySelector<HTMLSelectElement>("#chatSelect")!;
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
};
let repo: Repo | undefined,
  stamp = "",
  ticket = 0,
  starting = false;
$("#hideChat").innerHTML = icon("X");
$("#chatRefresh").innerHTML = icon("RefreshCw");
const current = () => live.get(select.value);
const alias = (id: string) => localStorage["chatName:" + id];
$("#renameChat").innerHTML = icon("Pencil");
$("#renameChat").onclick = async () => {
  const liveSession = current();
  const id = liveSession ? liveSession.thread : select.value;
  if (!liveSession && !id) return;
  const name = await ask(
    "대화 이름 변경",
    id
      ? "Workbench에서만 표시됩니다. 비우면 원래 제목으로 돌아갑니다."
      : "이 실행 탭에만 적용됩니다. Codex에 저장할 제목은 CLI에서 /rename으로 변경하세요.",
    id ? alias(id) || "" : liveSession?.alias || "",
    "저장",
  );
  if (name === null) return;
  if (id) {
    if (name) localStorage["chatName:" + id] = name.replace(/\s+/g, " ");
    else localStorage.removeItem("chatName:" + id);
  } else if (liveSession) liveSession.alias = name;
  await refresh();
};
let recent: { id: string; cwd: string; name?: string } | undefined;
const external = () => recent?.id === select.value && recent.cwd !== repo?.dir;
export function openRecent(s: { id: string; cwd: string; name?: string }) {
  recent = s;
  if (repo) selected.set(repo.dir, s.id);
  if (panel.hidden) fold(false);
  else void refresh();
}
function fit() {
  const s = current();
  if (s && s.el.clientWidth && s.el.clientHeight) s.fit.fit();
}
new ResizeObserver(fit).observe(host);

async function history() {
  const id = select.value;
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
  if (repo) selected.set(repo.dir, select.value);
  for (const session of live.values()) session.el.hidden = session !== s;
  log.hidden = !!s;
  host.hidden = !s;
  $("#renameChat").toggleAttribute("disabled", !select.value);
  showImages();
  $("#resumeChat").hidden = !!s || !select.value || external();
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
    if (!panel.hidden && !s.done) draft.focus();
  } else {
    log.textContent = select.value
      ? "대화 불러오는 중…"
      : "이 작업 폴더에 저장된 대화가 없습니다. 새 대화로 시작하세요.";
    void history();
  }
}
async function refresh() {
  if (panel.hidden || starting) return;
  const request = ++ticket;
  const dir = repo?.dir || "";
  const threads = dir
    ? await api<Thread[]>(dir, "chatThreads").catch((e) => {
        if (request === ticket) toast(e);
        return [];
      })
    : [];
  if (request !== ticket) return;
  const options = [...live]
    .filter(([, s]) => s.r.dir === dir)
    .map(
      ([key, s]) =>
        new Option(
          (s.done ? "종료" : "실행") +
            " · " +
            (s.alias || alias(s.thread) || s.el.title),
          key,
        ),
    );
  for (const t of threads) {
    const date = new Date(t.updated * 1000).toLocaleDateString() + "  ";
    const original = t.title || t.id;
    const option = new Option(date + (alias(t.id) || original), t.id);
    option.dataset.original = date + original;
    options.push(option);
  }
  if (recent && !options.some((o) => o.value === recent!.id)) {
    if (!options.length && dir) options.push(new Option("현재 작업 폴더", ""));
    options.push(
      new Option(alias(recent.id) || recent.name || recent.cwd, recent.id),
    );
  }
  select.replaceChildren(...options);
  const last = dir ? selected.get(dir) : recent?.id;
  if (last && options.some((o) => o.value === last)) select.value = last;
  display();
}
let sending = false;
const picker = document.querySelector<HTMLInputElement>("#chatFiles")!;
const strip = $("#chatImages");
$("#attachImages").innerHTML = icon("Paperclip");
$("#attachImages").onclick = () => picker.click();
function showImages() {
  const s = current();
  strip.replaceChildren();
  strip.hidden = !s?.images.length;
  if (!s) return;
  for (const picture of s.images) {
    const button = document.createElement("button");
    button.title = picture.name + " 삭제";
    button.setAttribute("aria-label", button.title);
    const img = new Image();
    img.alt = picture.name;
    img.src = picture.url;
    button.append(img, "×");
    button.onclick = () => {
      if (sending) return;
      s.images = s.images.filter((i) => i !== picture);
      showImages();
      renderDraft();
    };
    strip.append(button);
  }
}
function readImage(file: File): Promise<Picture> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject("이미지 읽기 실패");
    reader.onload = () => {
      const url = String(reader.result);
      const img = new Image();
      img.onload = () => resolve({ name: file.name, url, size: file.size });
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
  if (
    files.some(
      (f) =>
        !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
          f.type,
        ),
    )
  )
    return toast("PNG, JPEG, WebP, GIF 이미지를 첨부하세요.");
  const all = [...s.images, ...files];
  if (
    all.length > 6 ||
    all.some((f) => f.size > 10 * 1024 * 1024) ||
    all.reduce((n, f) => n + f.size, 0) > 20 * 1024 * 1024
  )
    return toast(
      "이미지 최대 6장 · 한 장 10MB · 합계 20MB까지 첨부할 수 있습니다.",
    );
  s.loading = true;
  renderDraft();
  const before = s.images;
  try {
    const loaded = await Promise.all(files.map(readImage));
    if (!s.done && before === s.images) s.images.push(...loaded);
    if (current() === s) {
      showImages();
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
    (!session.images.length && !draft.value.trim());
  $("#attachImages").toggleAttribute(
    "disabled",
    !active || sending || !!session?.loading,
  );
  $("#pasteDraft").toggleAttribute("disabled", disabled);
  $("#sendDraft").toggleAttribute("disabled", disabled);
}
function updateDraft() {
  renderDraft();
  if (!repo) return;
  if (draft.value) drafts.set(repo.dir, draft.value);
  else drafts.delete(repo.dir);
}
draft.oninput = updateDraft;
$("#clearDraft").onclick = () => {
  if (sending) return;
  const s = current();
  if (s) {
    s.images = [];
    showImages();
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
  if (!body.trim() && !s.images.length) return;
  sending = true;
  renderDraft();
  try {
    const images = s.images.map((image) => image.url);
    if (images.length) {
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
    await invoke(images.length ? "image_input" : "input", {
      id: s.id,
      ...(images.length ? { images } : {}),
      text: (body ? "\x1b[200~" + body + "\x1b[201~" : "") + (send ? "\r" : ""),
    });
    s.images = [];
    if (current() === s) showImages();
    if (current() !== s || draft.value !== value) return;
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
    ? select.selectedOptions[0].dataset.original ||
      select.selectedOptions[0].text
    : "새 대화";
  ++ticket;
  starting = true;
  status.textContent = "Codex 시작 중…";
  const container = document.createElement("div");
  container.className = "chatInstance";
  host.append(container);
  try {
    const s = await startChat(target, container, id);
    const key = "live:" + s.id;
    s.el.title = title + " #" + s.id;
    live.set(key, Object.assign(s, { thread: id, images: [] }));
    s.el.hidden = true;
    selected.set(target.dir, key);
    s.el.addEventListener("finished", () => {
      if (current() === s) display();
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
  if (!s) return launch(select.value);
  if (s.done) {
    live.delete(select.value);
    s.el.parentElement?.remove();
    s.x.dispose();
    void refresh();
  }
};
select.onchange = display;
$("#chatRefresh").onclick = refresh;
$("#hideChat").onclick = () => fold(true);
export function toggleChat() {
  fold(!panel.hidden);
}
export function switchChat(next?: Repo) {
  ++ticket;
  recent = undefined;
  repo = next;
  select.replaceChildren();
  showImages();
  log.replaceChildren();
  host.hidden = true;
  log.hidden = false;
  $("#resumeChat").hidden = true;
  $("#chatRepo").textContent = next?.name || "작업 폴더 없음";
  $("#chatRepo").title = next?.dir || "";
  draft.value = next ? drafts.get(next.dir) || "" : "";
  updateDraft();
  status.textContent = "";
  $("#newChat").toggleAttribute("disabled", !next);
  if (next) void refresh();
}
export function draftCode(dir: string, code: string) {
  if (dir !== repo?.dir) return toast("작업 폴더가 변경되었습니다.");
  if (external()) {
    select.selectedIndex = 0;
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
}).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
setInterval(() => {
  if (!document.hidden && !panel.hidden && !current() && !starting)
    void history();
}, 3000);
