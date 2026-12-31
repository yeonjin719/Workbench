import { openRecent } from "./chat";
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
const notified = new Map<string, string>();
const since = Date.now();
let busy = false;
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
      if (
        (s.state === "running" || s.state === "waiting") &&
        start - s.stamp > 3600000
      )
        s.state = "unknown";
    }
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
        openRecent(session);
      }
    };
    if (done.length && notifications.checked) {
      toast("Codex 완료 · " + done.map((s) => basename(s.cwd)).join(", "));
      await api("", "notifyDone").catch((e) => toast("macOS 알림 실패 · " + e));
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
void refresh();
setInterval(refresh, 6000);
