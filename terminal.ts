import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { $, ask, btn, bind, esc, toast, type Repo } from "./ui";
type Session = {
  id: number;
  r: Repo;
  job: string;
  x: Terminal;
  fit: FitAddon;
  el: HTMLElement;
  done: boolean;
};
const sessions = new Map<number, Session>();
const chats = new Map<number, Session>();
const queue: { r: Repo; job: string; ticket: number }[] = [];
let paused = false,
  checking = false,
  ticket = 0;
export function inUse(dir: string) {
  const inside = (r: Repo) => r.dir === dir || r.dir.startsWith(dir + "/");
  return (
    queue.some((q) => inside(q.r)) ||
    [...sessions.values(), ...chats.values()].some(
      (s) => !s.done && inside(s.r),
    )
  );
}
let seq = 0,
  selected = 0,
  active: Repo | undefined,
  busy = false;
const screen = $("#screen"),
  bar = $("#shells"),
  proc = document.createElement("div");
screen.append(proc);
let height = Number(localStorage.height) || 240;
function adjust(px: number) {
  height = Math.max(125, Math.min(px, window.innerHeight - 285));
  screen.style.flex = "none";
  screen.style.height = height + "px";
  localStorage.height = height;
}
$("#resize").onpointerdown = (e) => {
  e.preventDefault();
  window.onpointermove = (p) => adjust(window.innerHeight - p.clientY - 72);
  window.onpointerup = () => (window.onpointermove = null);
};
function fit() {
  const s = sessions.get(selected);
  if (s && !screen.hidden && screen.clientWidth) s.fit.fit();
}
new ResizeObserver(fit).observe(screen);
function show(id: number) {
  selected = id;
  for (const s of sessions.values()) s.el.hidden = id !== s.id;
  screen.hidden = !id;
  proc.hidden = id !== -1;
  if (id) adjust(height);
  draw();
  if (id === -1) stats();
  else if (id) {
    fit();
    sessions.get(id)?.x.focus();
  }
}
function draw() {
  const mine = [...sessions.values()].filter(
    (s) => s.r.dir === active?.dir || s.id === selected,
  );
  bar.innerHTML =
    btn("toggle", "터미널", "Terminal") +
    mine
      .map((s) =>
        btn(
          "s" + s.id,
          (s.job || "zsh") + " " + s.id + (s.done ? " · 종료" : ""),
          undefined,
          s.id === selected ? "active" : "",
          s.r.dir,
        ),
      )
      .join("") +
    btn("new", "", "Plus", "", "새 터미널") +
    '<span class="grow"></span>' +
    btn(
      "process",
      "프로세스" +
        (paused && queue.length ? " · 메모리 회복 대기" : "") +
        (queue.length ? " · 대기 " + queue.length : ""),
      "Activity",
      selected === -1 ? "active" : "",
    ) +
    (selected > 0
      ? btn("stop", "", "Square", "", "Ctrl+C") +
        btn("close", "", "X", "", "종료한 세션 닫기")
      : "") +
    btn("fold", "", "PanelBottom", "", "패널 접기");
}
export function switchShell(r?: Repo) {
  active = r;
  show(
    selected > 0
      ? [...sessions.values()].find((s) => s.r.dir === r?.dir && !s.done)?.id ||
          0
      : selected,
  );
}
export async function start(r: Repo, job = "", background = false) {
  await connect(r, job, background, screen);
}
export function startChat(r: Repo, parent: HTMLElement, conversation: string) {
  return connect(r, "codex", false, parent, conversation);
}
async function connect(
  r: Repo,
  job: string,
  background: boolean,
  parent: HTMLElement,
  conversation?: string,
) {
  const chat = job === "codex";
  const pool = chat ? chats : sessions;
  const id = ++seq,
    el = document.createElement("div");
  el.className = "terminal";
  parent.append(el);
  const x = new Terminal({
    scrollback: 1500,
    fontFamily: "Menlo, monospace",
    fontSize: 13,
    lineHeight: 1.2,
    theme: { background: "#101317", foreground: "#e1e6ed", cursor: "#79e2c2" },
  });
  const fitAddon = new FitAddon();
  x.loadAddon(fitAddon);
  const s = { id, r, x, job, el, fit: fitAddon, done: false };
  pool.set(id, s);
  el.hidden = background;
  x.open(el);
  if (chat) fitAddon.fit();
  else if (background) draw();
  else show(id);
  x.onData((text) => {
    if (!s.done) invoke("input", { id, text });
  });
  const resize = () => invoke("resize", { id, cols: x.cols, rows: x.rows });
  x.onResize(resize);
  try {
    await invoke("start", {
      id,
      dir: r.dir,
      job,
      node: r.version?.trim() || "",
      conversation: conversation ?? null,
    });
    if (!chat) fit();
    await resize();
    if (id === selected || (chat && el.offsetWidth)) x.focus();
    return s;
  } catch (e) {
    pool.delete(id);
    el.remove();
    x.dispose();
    if (chat) throw e;
    if (selected === id) show(0);
    else draw();
    throw e;
  }
}
async function next() {
  if (busy || checking || !queue.length) return;
  checking = true;
  const pressure = await invoke<number>("memory_pressure").catch(() => 0);
  checking = false;
  paused = pressure >= 2;
  draw();
  if (paused || !queue.length) return;
  busy = true;
  const { r, job } = queue.shift()!;
  try {
    await start(r, job, active?.dir !== r.dir || selected !== 0);
  } catch (e) {
    busy = false;
    toast(e);
    next();
  }
}
export async function install(r: Repo, job: string) {
  if (
    (await ask(
      "npm " + job,
      r.dir +
        "\n" +
        (job === "ci"
          ? "기존 node_modules를 지우고 재설치합니다."
          : "잠금 파일이 변경될 수 있습니다.") +
        " 설치 스크립트가 실행됩니다.",
    )) === null
  )
    return;
  queue.push({ r, job, ticket: ++ticket });
  draw();
  next();
}
async function stats() {
  const { list, pressure } = await invoke<{
    list: {
      id: number;
      pid: string;
      rss: string;
      name: string;
      port: string;
    }[];
    pressure: number;
  }>("processes");
  const groups = new Map<string, Session[]>();
  for (const s of sessions.values()) {
    if (!groups.has(s.r.dir)) groups.set(s.r.dir, []);
    groups.get(s.r.dir)!.push(s);
  }
  proc.innerHTML =
    '<div class="pad">시스템 메모리 압박 · ' +
    ({ 1: "정상", 2: "주의", 4: "위험" }[pressure] || "확인 불가") +
    "　/　Workbench 세션 " +
    sessions.size +
    "개" +
    (paused && queue.length
      ? " · 메모리 압박이 정상으로 돌아오면 자동으로 설치합니다"
      : "") +
    ([...sessions.values()].some((s) => s.done)
      ? btn("clear", "종료 세션 정리")
      : "") +
    "</div>" +
    queue
      .map((q) =>
        btn(
          "cancel" + q.ticket,
          q.r.name + " · npm " + q.job + " 대기 취소",
          "X",
        ),
      )
      .join("") +
    [...groups]
      .map(([dir, group]) => {
        const processes = list.filter((p) => sessions.get(p.id)?.r.dir === dir);
        const mb = Math.round(
          processes.reduce((total, p) => total + Number(p.rss), 0) / 1024,
        );
        const ports = processes
          .map((p) => p.port)
          .filter(Boolean)
          .join(", ");
        const dev = group.filter((s) => s.job === "dev" && !s.done);
        return (
          '<div class="row processGroup" title="' +
          esc(dir) +
          '"><strong>' +
          esc(group[0].r.name) +
          "</strong> · RSS " +
          mb +
          " MB " +
          esc(ports) +
          (dev.length
            ? btn(
                "devStop" + dev[0].id,
                "dev " + dev.length + "개 중단",
                "Square",
              )
            : "") +
          "</div>" +
          group
            .map(
              (s) =>
                '<div class="row">' +
                btn(
                  "s" + s.id,
                  (s.job || "zsh") + " " + s.id + (s.done ? " · 종료" : ""),
                  "Terminal",
                ) +
                list
                  .filter((p) => p.id === s.id)
                  .map(
                    (p) =>
                      "<code>" +
                      esc(p.name) +
                      " " +
                      p.pid +
                      " · " +
                      Math.round(+p.rss / 1024) +
                      "MB " +
                      esc(p.port) +
                      "</code>",
                  )
                  .join(" ") +
                (s.done
                  ? btn("again" + s.id, "다시 실행")
                  : btn("interrupt" + s.id, "Ctrl+C")) +
                "</div>",
            )
            .join("")
        );
      })
      .join("");
}
function dispose(s: Session) {
  s.el.remove();
  s.x.dispose();
  sessions.delete(s.id);
}
bind(proc, async (id) => {
  if (id === "clear") {
    for (const s of sessions.values()) if (s.done) dispose(s);
    draw();
    return stats();
  }
  if (id.startsWith("cancel")) {
    const i = queue.findIndex((q) => q.ticket === +id.slice(6));
    if (i >= 0) queue.splice(i, 1);
    draw();
    stats();
    return;
  }
  const s = sessions.get(+id.replace(/\D/g, ""))!;
  if (!s) return;
  if (id.startsWith("devStop")) {
    const targets = [...sessions.values()].filter(
      (t) => t.r.dir === s.r.dir && t.job === "dev" && !t.done,
    );
    if (
      !targets.length ||
      (await ask(
        "개발 서버 " + targets.length + "개를 중단할까요?",
        s.r.dir +
          "\nWorkbench에서 실행한 npm run dev 세션에 Ctrl+C를 보냅니다.",
      )) === null
    )
      return;
    for (const t of targets)
      if (!t.done)
        await invoke("input", { id: t.id, text: "\x03" }).catch(toast);
    return stats();
  }
  if (id.startsWith("again")) {
    if (["ci", "install"].includes(s.job)) install(s.r, s.job);
    else start(s.r, s.job);
  } else if (id.startsWith("interrupt"))
    invoke("input", { id: s.id, text: "\x03" });
  else show(s.id);
});
bind(bar, (id) => {
  const s = sessions.get(selected);
  if (id === "new" && active) start(active);
  if (id === "toggle") {
    if (selected > 0) show(0);
    else if (active) {
      const prev = [...sessions.values()].find(
        (t) => t.r.dir === active?.dir && !t.done,
      );
      if (prev) show(prev.id);
      else start(active);
    }
  }
  if (id === "fold") show(0);
  if (id === "process") show(selected === -1 ? 0 : -1);
  if (id === "stop" && s && !s.done)
    invoke("input", { id: selected, text: "\x03" });
  if (id === "close" && s) {
    if (!s.done) return toast("셸에서 exit 또는 Ctrl+D로 종료하세요");
    dispose(s);
    show(0);
  }
  if (/^s\d/.test(id)) show(+id.slice(1));
});
export async function initShell(onPressure: () => void) {
  await listen<[number, number[]]>("output", (e) => {
    const [id, data] = e.payload;
    (chats.get(id) ?? sessions.get(id))?.x.write(Uint8Array.from(data));
  });
  await listen<[number, number]>("ended", (e) => {
    const [id, code] = e.payload;
    const s = chats.get(id) ?? sessions.get(id);
    if (!s) return;
    s.done = true;
    s.x.writeln("\r\n[종료 " + code + "]");
    if (chats.delete(id)) {
      s.el.dispatchEvent(new Event("finished"));
      return;
    }
    draw();
    if (["ci", "install"].includes(s.job)) {
      busy = false;
      toast(s.r.name + " · npm " + s.job + " 종료 " + code);
      next();
    }
  });
  setInterval(() => {
    if (queue.length && !busy) next();
    if (selected === -1 && !document.hidden) stats();
  }, 4000);
  setInterval(async () => {
    if ((await invoke<number>("memory_pressure").catch(() => 0)) >= 2)
      onPressure();
  }, 15000);
  show(0);
}
