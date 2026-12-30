import { classHighlighter, highlightTree } from "@lezer/highlight";
import { EditorView, Decoration } from "@codemirror/view";
import { syntaxHighlighting } from "@codemirror/language";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { markdown } from "@codemirror/lang-markdown";
import { json } from "@codemirror/lang-json";
const ts = javascript({ typescript: true, jsx: true });
export function language(file: string) {
  const ext = file.split(".").pop()!;
  const lang =
    ext === "json"
      ? json()
      : ext === "md"
        ? markdown()
        : ext === "css"
          ? css()
          : ["html", "astro"].includes(ext)
            ? html()
            : ts;
  const frontmatter = EditorView.decorations.compute(["doc"], (state) => {
    const src = state.doc.sliceString(0, Math.min(state.doc.length, 80000));
    const header = src.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
    if (!header) return Decoration.none;
    const marks: ReturnType<Decoration["range"]>[] = [];
    highlightTree(
      ts.language.parser.parse(header[1]),
      classHighlighter,
      (from, to, cls) =>
        marks.push(Decoration.mark({ class: cls }).range(from + 4, to + 4)),
    );
    return Decoration.set(marks);
  });
  return [
    lang,
    syntaxHighlighting(classHighlighter),
    ext === "astro" ? frontmatter : [],
  ];
}
