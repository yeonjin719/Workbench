import { fileIcon } from "./material";
import { invoke } from "@tauri-apps/api/core";
import {
  createElement,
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
} from "lucide";
export const icons = {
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
