import { listen } from "@tauri-apps/api/event";
import { updateTabs, type ChatTarget } from "./chat";
import { $, api, input, esc, basename, toast } from "./ui";
const labels = {
  running: "실행 중",
  waiting: "응답 대기",
  done: "완료",
  stopped: "중단",
  error: "오류",
  unknown: "확인 불가",
};
type Session = {
  id: string;
  cwd: string;
  name?: string;
  stamp: number;
  turn?: string;
  at?: string;
  state: keyof typeof labels;
};
const dialog = document.querySelector<HTMLDialogElement>("#activity")!;
const notifications = input("#notifyDone");
notifications.checked = localStorage.notifyDone !== "off";
notifications.onchange = () => {
  localStorage.notifyDone = notifications.checked ? "on" : "off";
};
const pin = input("#pinWaiting");
pin.checked = localStorage.pinWaiting !== "off";
pin.onchange = () => {
  localStorage.pinWaiting = pin.checked ? "on" : "off";
  void refresh();
};
let pending: ChatTarget[] = [];
let previousPins = "";
async function pinRequests(sessions: ChatTarget[]) {
  pending = pin.checked ? sessions : [];
  const data = JSON.stringify(
    pending.map((s) => ({
      id: s.id,
      label: "응답 필요 · " + basename(s.cwd) + " · " + s.id.slice(-6),
    })),
  );
  const bar = $("#waitingChats");
  bar.hidden = !pending.length;
  for (const button of bar.querySelectorAll("button")) {
    if (!pending.some((t) => t.id === button.dataset.id)) button.remove();
  }
  for (const s of pending) {
    const label =
      "응답 필요 · " +
      basename(s.cwd) +
      " · " +
      (localStorage["chatName:" + s.id] || s.name || s.id.slice(-6));
    const button =
      bar.querySelector<HTMLButtonElement>(
        'button[data-id="' + CSS.escape(s.id) + '"]',
      ) || document.createElement("button");
    button.dataset.id = s.id;
    if (button.textContent !== label) button.textContent = label;
    button.title = label + " · 해당 대화 열기";
    button.onclick = () => navigate(s);
    if (!button.isConnected) bar.append(button);
  }
  if (data === previousPins) return;
  await api("", "pinWaiting", { items: data });
  previousPins = data;
}
const notified = new Map<string, string>();
const since = Date.now();
let busy = false;
let navigate: (s: ChatTarget) => void;
function notify(s: Session) {
  const button = document.createElement("button");
  button.textContent =
    "Codex 완료 · " +
    basename(s.cwd) +
    " · " +
    (localStorage["chatName:" + s.id] || s.name || s.id.slice(-6));
  button.onclick = () => {
    button.remove();
    navigate(s);
  };
  $("#chatAlerts").append(button);
  setTimeout(() => button.remove(), 9000);
  return api("", "notifyDone", {
    id: s.id,
    folder: basename(s.cwd) + " · " + s.id.slice(-6),
  });
}
async function refresh() {
  if (busy) return;
  busy = true;
  const start = Date.now();
  try {
    const sessions = await api<Session[]>("", "activity");
    const done = sessions.filter(
      (s) =>
        s.state === "done" &&
        notified.get(s.id) !== (s.turn || s.at) &&
        Date.parse(s.at || "") >= since,
    );
    for (const s of done) notified.set(s.id, s.turn || s.at!);
    for (const s of sessions) {
      if (s.state === "running" && start - s.stamp > 3600000)
        s.state = "unknown";
    }
    const waiting = await updateTabs(sessions);
    await pinRequests(waiting).catch((e) => toast("고정 알림 오류 · " + e));
    const active = sessions.filter(
      (s) => s.state === "running" || s.state === "waiting",
    ).length;
    $("#codex").textContent = active ? "Codex 현황 · " + active : "Codex 현황";
    $("#sessions").innerHTML =
      sessions
        .map(
          (s) =>
            '<div class="session"><button type="button" class="ellipsis" data-id="' +
            esc(s.id) +
            '" title="' +
            esc(s.cwd) +
            '">' +
            esc(localStorage["chatName:" + s.id] || s.name || basename(s.cwd)) +
            '</button><strong class="' +
            esc(s.state) +
            '">' +
            esc(labels[s.state]) +
            '</strong><small class="muted ellipsis">' +
            esc(basename(s.cwd)) +
            " · " +
            esc(s.id.slice(-6)) +
            " · " +
            new Date(s.stamp).toLocaleString() +
            "</small></div>",
        )
        .join("") || "최근 세션이 없습니다.";
    $("#sessions").onclick = (e) => {
      const id = (e.target as Element).closest<HTMLButtonElement>("button")
        ?.dataset.id;
      const session = sessions.find((s) => s.id === id);
      if (session) {
        dialog.close();
        navigate(session);
      }
    };
    if (done.length && notifications.checked) {
      await Promise.all(done.map(notify)).catch((e) =>
        toast("macOS 알림 실패 · " + e),
      );
    }
  } catch (e) {
    $("#codex").textContent = "Codex 현황";
    $("#sessions").textContent = "로컬 세션을 읽을 수 없습니다. " + String(e);
  } finally {
    busy = false;
  }
}
$("#codex").onclick = () => {
  dialog.showModal();
  void refresh();
};
export async function initActivity(open: (s: ChatTarget) => void) {
  navigate = open;
  async function clicked() {
    const target = await api<ChatTarget | null>("", "notificationTarget");
    if (target) navigate(target);
  }
  await listen<string>("waiting-click", ({ payload }) => {
    const target = pending.find((t) => t.id === payload);
    if (target) navigate(target);
  });
  await listen("notification-click", clicked);
  await listen("notification-error", () =>
    toast("시스템 설정 → 알림에서 Workbench 알림을 허용하세요."),
  );
  void clicked();
  void refresh();
  setInterval(refresh, 6000);
}
