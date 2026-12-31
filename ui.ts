import { fileIcon } from "./material";
import { invoke } from "@tauri-apps/api/core";
import {
  createElement,
  Maximize2,
  Minimize2,
  Paperclip,
  Pencil,
  Settings,
  RefreshCw,
  Folder,
  FolderOpen,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Files,
  GitCompare,
  History,
  Terminal,
  PanelsTopLeft,
  Search,
  ChevronRight,
  ChevronLeft,
  Check,
  Plus,
  Minus,
  X,
  Activity,
  Copy,
  ArrowUpRight,
  BookOpen,
  MessageSquare,
  Play,
  Square,
  PanelBottom,
  FileText,
  GitCommitHorizontal,
  Camera,
  ChevronDown,
  TriangleAlert,
  Undo2,
} from "lucide";
export const icons = {
  Maximize2,
  Minimize2,
  Paperclip,
  Pencil,
  Settings,
  RefreshCw,
  Folder,
  FolderOpen,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Files,
  GitCompare,
  History,
  Terminal,
  PanelsTopLeft,
  Search,
  ChevronRight,
  ChevronLeft,
  Check,
  Plus,
  Minus,
  X,
  Activity,
  Copy,
  ArrowUpRight,
  BookOpen,
  MessageSquare,
  Play,
  Square,
  PanelBottom,
  FileText,
  GitCommitHorizontal,
  Camera,
  ChevronDown,
  TriangleAlert,
  Undo2,
};
export const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
export const input = (s: string) =>
  document.querySelector<HTMLInputElement>(s)!;
export const esc = (x: unknown) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const icon = (i: keyof typeof icons) =>
  createElement(icons[i], { width: 15, height: 15, "stroke-width": 1.75 })
    .outerHTML;
export function btn(
  id: string,
  label: string,
  i?: keyof typeof icons,
  cls = "",
  title = "",
) {
  return (
    '<button data-id="' +
    esc(id) +
    '" class="' +
    cls +
    '" title="' +
    esc(title || label) +
    '" aria-label="' +
    esc(title || label) +
    '">' +
    (i === "FileText" ? fileIcon(title) : i ? icon(i) : "") +
    (label ? '<span class="ellipsis">' + esc(label) + "</span>" : "") +
    "</button>"
  );
}
export function bind(el: HTMLElement, fn: (id: string) => unknown) {
  el.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>(
      "button[data-id]",
    );
    if (b) {
      e.stopPropagation();
      fn(b.dataset.id!);
    }
  };
}
let timer = 0;
export function toast(e: unknown) {
  const t = $("#toast");
  t.hidden = false;
  t.innerText = String(e);
  clearTimeout(timer);
  timer = window.setTimeout(() => (t.hidden = true), 6000);
}
window.onunhandledrejection = (e) => toast(e.reason);
window.onerror = (m) => toast(m);
export function ask(
  title: string,
  body: string | HTMLElement,
  initial?: string,
  confirmLabel = "확인",
): Promise<string | null> {
  const d = $("#ask") as HTMLDialogElement;
  if (d.open) return Promise.resolve(null);
  d.querySelector("h3")!.textContent = title;
  d.querySelector("div")!.replaceChildren(body);
  const area = d.querySelector("textarea")!;
  area.hidden = initial === undefined;
  area.value = initial ?? "";
  d.querySelector("button.primary")!.textContent = confirmLabel;
  d.returnValue = "";
  d.showModal();
  if (!area.hidden) area.focus();
  return new Promise((resolve) => {
    d.oncancel = () => resolve(null);
    d.querySelector("form")!.onsubmit = (event) => {
      event.preventDefault();
      const confirmed = (event.submitter as HTMLButtonElement)?.value === "ok";
      d.close();
      resolve(confirmed ? area.value.trim() : null);
    };
  });
}
export type Repo = {
  taskLinks?: string;
  dir: string;
  name: string;
  linked: boolean;
  installed: boolean;
  version: string | null;
};
export type Task = { dir: string; title: string; repos: Repo[] };
export function api<T = string>(
  dir: string,
  action: string,
  args: Record<string, string> = {},
) {
  return invoke<T>("request", { a: { dir, action, ...args } });
}
export const basename = (s: string) => s.split("/").pop()!;
export const copy = async (s: string) => {
  await navigator.clipboard.writeText(s);
  toast("복사했습니다");
};

// Keep the handle outside the scrollable panel so it stays reachable when folded.
export function divider(
  panel: HTMLElement,
  name: string,
  label: string,
  shortcut: string,
  right = false,
) {
  const handle = document.createElement("div");
  handle.className = "divider";
  const widthKey = "width:" + name,
    foldKey = "fold:" + name;
  const setWidth = (value: string) => {
    panel.style.width = value;
    if (value) localStorage[widthKey] = value;
    else localStorage.removeItem(widthKey);
  };
  panel.style.width = localStorage[widthKey] || "";
  handle.innerHTML = '<button type="button"></button>';
  const button = handle.querySelector("button")!;
  const fold = (hidden: boolean) => {
    panel.hidden = hidden;
    localStorage[foldKey] = hidden ? "1" : "0";
    button.innerHTML = icon(hidden !== right ? "ChevronRight" : "ChevronLeft");
    button.title = label + (hidden ? " 펼치기" : " 접기") + " " + shortcut;
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-expanded", String(!hidden));
  };
  fold((localStorage[foldKey] ?? (panel.hidden ? "1" : "0")) === "1");
  button.onclick = () => fold(!panel.hidden);
  button.onkeydown = (e) => {
    if (e.key === "Home") {
      setWidth("");
      e.preventDefault();
      return;
    }
    if (panel.hidden || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    resize(panel.offsetWidth + ((e.key === "ArrowLeft") !== right ? -16 : 16));
    setWidth(panel.style.width);
  };
  handle.title = "드래그 또는 ← →로 너비 조절 · 더블클릭 또는 Home으로 초기화";
  function resize(px: number) {
    panel.style.width = Math.round(Math.max(0, px)) + "px";
    panel.style.width = panel.offsetWidth + "px";
  }
  handle.ondblclick = (e) => {
    if (e.target === handle) setWidth("");
  };
  dragDivider(
    handle,
    () => {
      if (panel.hidden) return;
      const width = panel.offsetWidth;
      return (dx) => resize(width + dx * (right ? -1 : 1));
    },
    () => setWidth(panel.style.width),
  );
  if (right) panel.before(handle);
  else panel.after(handle);
  return fold;
}

function dragDivider(
  handle: HTMLElement,
  start: () => ((dx: number) => void) | undefined,
  save: () => void,
) {
  handle.onpointerdown = (e) => {
    if (e.button !== 0 || e.target !== handle) return;
    const move = start();
    if (!move) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add("dragging");
    handle.onpointermove = (event) => move(event.clientX - e.clientX);
    handle.onlostpointercapture = () => {
      handle.onpointermove = null;
      handle.classList.remove("dragging");
      save();
    };
  };
}

export function diffDivider(left: HTMLElement, right: HTMLElement) {
  const handle = document.createElement("div");
  handle.className = "divider diffDivider";
  handle.tabIndex = 0;
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-label", "변경 전후 너비 조절");
  handle.setAttribute("aria-orientation", "vertical");
  handle.setAttribute("aria-valuemin", "15");
  handle.setAttribute("aria-valuemax", "85");
  handle.title =
    "드래그 또는 ← →로 변경 전후 너비 조절 · 더블클릭 또는 Home으로 반반 보기";
  left.after(handle);
  const percent = () => Number(handle.getAttribute("aria-valuenow"));
  function resize(value: number) {
    const ratio = Math.max(15, Math.min(85, Math.round(value)));
    left.style.flexGrow = String(ratio);
    right.style.flexGrow = String(100 - ratio);
    handle.setAttribute("aria-valuenow", String(ratio));
  }
  const save = () => {
    localStorage.diffSplitPercent = percent();
  };
  resize(Number(localStorage.diffSplitPercent) || 50);
  dragDivider(
    handle,
    () => {
      const width = left.offsetWidth + right.offsetWidth;
      const initial = percent();
      return (dx) => resize(initial + (100 * dx) / width);
    },
    save,
  );
  handle.ondblclick = () => {
    resize(50);
    save();
  };
  handle.onkeydown = (e) => {
    if (e.key === "Home") resize(50);
    else if (e.key === "ArrowLeft") resize(percent() - 5);
    else if (e.key === "ArrowRight") resize(percent() + 5);
    else return;
    e.preventDefault();
    save();
  };
}

export function images(parent: HTMLElement, ...sources: string[]) {
  parent.innerHTML = '<div class="imagePair"></div>';
  const box = parent.firstElementChild!;
  sources.forEach((src, i) => {
    const fig = document.createElement("figure");
    const title = sources.length === 1 ? "이미지" : ["변경 전", "변경 후"][i];
    const caption = document.createElement("figcaption");
    caption.textContent = title;
    fig.append(caption);
    if (src) {
      const image = new Image();
      image.alt = title;
      image.onload = () => {
        caption.textContent =
          title + " · " + image.naturalWidth + " × " + image.naturalHeight;
      };
      image.onerror = () => {
        image.hidden = true;
        caption.textContent = title + " · 이미지를 읽을 수 없습니다";
      };
      image.src = src;
      fig.append(image);
    } else fig.append("파일 없음");
    box.append(fig);
  });
}

export const isSvg = (name: string) => /\.svg$/i.test(name);
export function previewSvg(name: string, ...sources: string[]) {
  const dialog = $("#svgPreview") as HTMLDialogElement;
  $("#svgTitle").textContent = name;
  const body = $("#svgFigures");
  images(body, ...sources);
  $("#svgBackground").onclick = () => {
    $("#svgBackground").textContent = body.classList.toggle("light")
      ? "어두운 배경"
      : "밝은 배경";
  };
  dialog.onclose = () => body.replaceChildren();
  dialog.showModal();
}
