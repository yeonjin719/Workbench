import { EditorView, Decoration, lineNumbers } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { language } from "./colors";
import { api, ask, bind, btn, esc, icon } from "./ui";

export type Conflict = {
  conflict: true;
  active: boolean;
  base: string;
  source: string;
  target: string;
  branch: string;
  tree: string;
  files: { file: string; ours?: string; theirs?: string }[];
};

export function showConflicts(dir: string, plan: Conflict): Promise<boolean> {
  const dialog = document.createElement("dialog");
  dialog.id = "conflicts";
  dialog.setAttribute("aria-labelledby", "conflictTitle");
  const { active, files, base, source, branch, target } = plan;
  const from = active ? branch : "origin/" + branch;
  const summary = active
    ? "develop 병합 진행 중 · 닫아도 병합 상태는 유지됩니다."
    : "병합 전 검사 · 작업 폴더와 브랜치는 변경되지 않았습니다.";
  dialog.innerHTML = `<header><strong id="conflictTitle">${icon("TriangleAlert")} develop 병합 충돌 · ${files.length}개 파일</strong><span class="grow"></span>${btn("dismiss", "닫기", "X")}</header>
 <p>${summary}<br><code>${esc(from)} @ ${esc(source.slice(0, 8))} → develop @ ${esc(base.slice(0, 8))} · ${esc(target)}</code></p>
 <section class="conflictGrid">
 <section class="conflictPaths">${files.map(({ file }, i) => btn("path" + i, file, "FileText", "", file)).join("")}</section>
 ${["develop", from, active ? "충돌 발생 당시" : "예상 병합 결과"].map((label) => '<section class="conflictPane"><strong class="ellipsis" title="' + esc(label) + '">' + esc(label) + "</strong><section></section></section>").join("")}
 </section>
 <nav><span class="grow muted" role="status"></span>${active ? btn("abort", "병합 취소", "Undo2", "warn") : ""}${btn("prompt", "Codex 해결 요청 복사", "Copy", "primary")}</nav>`;
  document.body.append(dialog);
  const status = dialog.querySelector<HTMLElement>('[role="status"]')!;
  const panes = Array.from(
    dialog.querySelectorAll<HTMLElement>(".conflictPane section"),
  );
  const editors: EditorView[] = [];
  const clear = () => editors.splice(0).forEach((v) => v.destroy());
  let selected = -1;
  async function select(index: number) {
    if (index === selected) return;
    selected = index;
    clear();
    const { file, ours, theirs } = files[index];
    dialog
      .querySelectorAll(".conflictPaths button")
      .forEach((b, i) => b.classList.toggle("active", i === index));
    panes.forEach((p) => (p.textContent = "불러오는 중…"));
    const blob = (base?: string) =>
      base ? api(dir, "content", { base }) : null;
    const values = await Promise.allSettled([
      blob(ours),
      blob(theirs),
      plan.tree ? api(dir, "mergeResult", { base: plan.tree, file }) : null,
    ]);
    if (!dialog.open || selected !== index) return;
    const merged = values[2];
    const result = merged.status === "fulfilled" ? merged.value : null;
    const marker = result?.match(/^<{7,} .*/m);
    const line = marker ? result!.slice(0, marker.index).split("\n").length : 1;
    values.forEach((value, i) => {
      const parent = panes[i];
      parent.replaceChildren();
      if (value.status === "rejected" || value.value?.includes("\0")) {
        parent.textContent = "텍스트 미리보기를 제공할 수 없습니다.";
        return;
      }
      const doc = value.value;
      if (doc === null) {
        parent.textContent = i === 2 ? "병합 결과 없음" : "파일 없음";
        return;
      }
      const mark = Decoration.line({ class: "conflictMarker" });
      const marks =
        i === 2
          ? Array.from(
              doc.matchAll(/^(?:<{7,}|>{7,}|={7,}|\|{7,})(?: .*)?$/gm),
              (m) => mark.range(m.index),
            )
          : [];
      const editor = new EditorView({
        parent,
        doc,
        extensions: [
          oneDark,
          language(file),
          lineNumbers(),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.decorations.of(Decoration.set(marks)),
        ],
      });
      editors.push(editor);
      const pos = editor.state.doc.line(
        Math.min(line, editor.state.doc.lines),
      ).from;
      editor.dispatch({
        effects: EditorView.scrollIntoView(pos, { y: "center" }),
      });
    });
  }
  return new Promise<boolean>((resolve) => {
    function finish(aborted = false) {
      dialog.close();
      clear();
      dialog.remove();
      resolve(aborted);
    }
    dialog.oncancel = (e) => {
      e.preventDefault();
      finish();
    };
    bind(dialog, async (id) => {
      if (id === "dismiss") return finish();
      if (id.startsWith("path")) return select(Number(id.slice(4)));
      try {
        if (id === "prompt") {
          const request = [
            "아래 Git 충돌의 양쪽 변경 의도를 확인하고 해결해줘. 커밋과 푸시는 하지 말아줘.",
            active
              ? "진행 중인 develop 병합의 충돌을 해결하고 검증 결과를 알려줘."
              : "사전 검사에서 발견된 충돌이야. develop은 직접 변경하지 말고 작업 브랜치에서 해결 방안을 확인해줘.",
            "작업 폴더 " + dir,
            "develop 위치 " + target,
            "develop " + base,
            from + " " + source,
            ...files.map((f) => "- " + f.file),
          ].join("\n");
          await navigator.clipboard.writeText(request);
          status.textContent = "요청을 복사했습니다.";
        }
        if (id === "abort" && active) {
          const answer = ask(
            "develop 병합을 취소할까요?",
            target +
              "\n진행 중인 병합을 되돌리고 develop 브랜치에 남습니다. 충돌 후 수정한 내용이 있으면 취소를 중단합니다.",
            undefined,
            "병합 취소 실행",
          );
          document
            .querySelector<HTMLButtonElement>('#ask [value="cancel"]')!
            .focus();
          if ((await answer) === null) return;
          dialog.querySelectorAll("button").forEach((b) => (b.disabled = true));
          dialog.oncancel = (e) => e.preventDefault();
          await api(dir, "abortDevelop", { plan: JSON.stringify(plan) });
          finish(true);
        }
      } catch (error) {
        dialog.oncancel = (e) => {
          e.preventDefault();
          finish();
        };
        dialog.querySelectorAll("button").forEach((b) => (b.disabled = false));
        status.textContent = String(error);
      }
    });
    dialog.showModal();
    if (files.length) void select(0);
    else
      status.textContent =
        "파일 목록을 확인할 수 없습니다. 터미널에서 충돌을 확인하세요.";
  });
}
