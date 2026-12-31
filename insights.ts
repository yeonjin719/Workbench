import { api, esc, btn, ask, copy, toast } from "./ui";
import { draftCode } from "./chat";
import { EditorView } from "@codemirror/view";

export function counts(add: number, del: number) {
  const ratio = add + del ? (100 * add) / (add + del) : 0;
  return (
    '<span class="delta"><span>+' +
    add +
    "</span> <span>−" +
    del +
    "</span></span>" +
    (add + del
      ? '<i class="statBar" style="--added:' +
        ratio +
        '%" aria-hidden="true"></i>'
      : "")
  );
}
type Stat = [number | null, number | null];
type Row = { file: string; kind: string; end?: string; r: { dir: string } };
export async function statistics(panel: HTMLElement, rows: Row[]) {
  const target = panel.querySelector<HTMLElement>(".statTotal");
  if (!target || !rows.length) return;
  const dirs = new Map(rows.map((c) => [c.r.dir, c]));
  const result = await Promise.all(
    [...dirs].map(async ([dir, c]) => {
      const args = c.end ? { base: c.kind, end: c.end } : undefined;
      return [
        dir,
        await api<Record<string, Record<string, Stat>>>(
          dir,
          "stats",
          args,
        ).catch(() => null),
      ] as const;
    }),
  );
  if (!target.isConnected) return;
  const data = new Map(result);
  const labels = Array.from(panel.querySelectorAll<HTMLElement>("[data-stat]"));
  const totals = new Map<string, Stat | undefined>();
  let add = 0,
    del = 0,
    missing = 0,
    binary = 0;
  rows.forEach((c) => {
    const repo = data.get(c.r.dir);
    const stat = repo?.[c.end ? "branch" : c.kind]?.[c.file];
    const key = c.r.dir + "\0" + c.file;
    if (totals.has(key) && repo?.net)
      totals.set(key, repo.net[c.file] ?? [0, 0]);
    else totals.set(key, stat);
  });
  for (const label of labels) {
    const c = rows[Number(label.dataset.stat)];
    const stat = data.get(c.r.dir)?.[c.end ? "branch" : c.kind]?.[c.file];
    if (!Array.isArray(stat)) label.textContent = "—";
    else if (stat[0] === null || stat[1] === null) label.textContent = "BIN";
    else label.innerHTML = counts(stat[0], stat[1]);
  }
  for (const stat of totals.values()) {
    if (!Array.isArray(stat)) missing++;
    else if (stat[0] === null || stat[1] === null) binary++;
    else {
      add += stat[0];
      del += stat[1];
    }
  }
  target.innerHTML =
    totals.size +
    "개 파일 " +
    counts(add, del) +
    (binary ? " · BIN " + binary : "") +
    (missing ? " · 미집계 " + missing : "");
}

export function graph() {
  const lanes: string[] = [];
  const palette = ["#77cbb7", "#a3bafa", "#dda6f3", "#e7ba7d", "#88c9e6"];
  const x = (i: number) => 7 + i * 12;
  const color = (i: number) => palette[i % palette.length];
  return (sha: string, parents: string[]) => {
    const incoming = lanes.indexOf(sha);
    const col = incoming < 0 ? lanes.length : incoming;
    const before = lanes.slice();
    lanes.splice(col, 1, ...parents.filter((p) => !lanes.includes(p)));
    const width = x(Math.max(col + 1, lanes.length, before.length));
    const path = (
      from: number,
      to: number,
      start: number,
      end: number,
      lane: number,
    ) =>
      `<path d="M${x(from)} ${start} C${x(from)} ${(start + end) / 2} ${x(to)} ${(start + end) / 2} ${x(to)} ${end}" stroke="${color(lane)}" stroke-width="2" fill="none"/>`;
    return (
      `<svg class="gitGraph" width="${width}" height="56" aria-label="부모 커밋 ${parents.length}개">` +
      before
        .map((p, i) =>
          p === sha
            ? path(i, i, 0, 28, i)
            : path(i, lanes.indexOf(p), 0, 56, i),
        )
        .join("") +
      parents
        .map((p) => path(col, lanes.indexOf(p), 28, 56, lanes.indexOf(p)))
        .join("") +
      `<circle cx="${x(col)}" cy="28" r="4" fill="${color(col)}" stroke="#15181e"/></svg>`
    );
  };
}

export const isImage = (file: string) =>
  /\.(png|jpe?g|webp|gif|bmp|avif|ico)$/i.test(file);
export function images(parent: HTMLElement, left: string, right: string) {
  parent.innerHTML = '<div class="imagePair"></div>';
  const box = parent.firstElementChild!;
  [left, right].forEach((src, i) => {
    const fig = document.createElement("figure");
    const title = i ? "변경 후" : "변경 전";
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
        caption.textContent = title + " · 이미지를 읽을 수 없습니다";
      };
      image.src = src;
      fig.append(image);
    } else fig.append("파일 없음");
    box.append(fig);
  });
}

export function codeActions(
  dir: string,
  file: string,
  base: string | undefined,
  showMenu: (
    e: MouseEvent,
    html: string,
    select: (action: string) => void,
  ) => void,
) {
  return EditorView.domEventHandlers({
    contextmenu(e, v) {
      if (e.shiftKey || (e.target as Element).closest(".cm-deletedChunk"))
        return false;
      const { doc, selection } = v.state;
      const { from, to, empty } = selection.main;
      const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? from;
      const line = doc.lineAt(pos).number;
      const canRequest = !empty && pos >= from && pos <= to;
      if (!canRequest && base === undefined) return false;
      e.preventDefault();
      showMenu(
        e,
        (canRequest
          ? btn("draftEdit", "Codex 패널에서 수정 요청", "MessageSquare") +
            btn("requestEdit", "수정 요청 복사…", "Copy") +
            btn("copyCode", "선택 코드 복사", "Copy")
          : "") +
          (base !== undefined
            ? btn("blame", "Git Blame · " + line + "행", "History")
            : ""),
        async (action) => {
          if (action === "blame") {
            if (!base && v.state.doc !== doc)
              return toast("코드가 바뀌었습니다. 다시 선택하세요.");
            if (
              !base &&
              (await api(dir, "read", { file })) !== v.state.sliceDoc()
            )
              return toast("저장한 파일에서 다시 시도하세요.");
            const info = await api<{
              sha: string;
              author: string;
              time: string;
              summary: string;
            }>(dir, "blame", { file, base: base || "", line: String(line) });
            if (/^0+$/.test(info.sha))
              return toast("아직 커밋되지 않은 줄입니다.");
            const date = new Date(
              Number(info.time) * 1000,
            ).toLocaleDateString();
            if (
              (await ask(
                "Git Blame · " + line + "행",
                file +
                  "\n" +
                  info.author +
                  " · " +
                  date +
                  "\n" +
                  info.summary +
                  "\n" +
                  info.sha,
                undefined,
                "커밋 SHA 복사",
              )) !== null
            )
              await copy(info.sha);
            return;
          }
          const code = doc.sliceString(from, to);
          if (action === "copyCode") return copy(code);
          const where =
            dir +
            "/" +
            file +
            ":" +
            doc.lineAt(from).number +
            "-" +
            doc.lineAt(to - 1).number;
          if (action === "draftEdit")
            return draftCode(dir, where + "\n" + code);
          const prompt = await ask(
            "Codex 수정 요청",
            where +
              "\n요청 내용을 입력하면 위치와 선택한 코드가 함께 복사됩니다.",
            "",
            "요청 복사",
          );
          if (prompt) await copy(prompt + "\n\n" + where + "\n\n" + code);
        },
      );
      return true;
    },
  });
}
