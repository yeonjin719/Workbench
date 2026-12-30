import {
  Decoration,
  EditorView,
  MatchDecorator,
  ViewPlugin,
  WidgetType,
} from "@codemirror/view";
const hex = (n: number) => n.toString(16).padStart(2, "0");
const ctx = document.createElement("canvas").getContext("2d")!;
function rgba(value: string) {
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = value;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return { color: "#" + [r, g, b].map(hex).join(""), alpha: a };
}
class Swatch extends WidgetType {
  constructor(readonly value: string) {
    super();
  }
  eq(other: Swatch) {
    return this.value === other.value;
  }
  toDOM(view: EditorView) {
    const el = document.createElement("button");
    el.className = "swatch";
    el.disabled = view.state.readOnly;
    el.style.backgroundColor = this.value;
    el.title = this.value;
    el.setAttribute("aria-label", "색상 " + this.value);
    el.onclick = () => {
      const from = view.posAtDOM(el),
        to = from + this.value.length;
      const dialog = document.createElement("dialog");
      const { color, alpha } = rgba(this.value);
      dialog.innerHTML =
        '<form method="dialog"><h3>색상 변경</h3><div class="row"><input type="color" aria-label="색상"><output></output></div><label>불투명도<input type="range" min="0" max="255"></label><nav><button value="cancel">취소</button><button class="primary" value="ok">적용</button></nav></form>';
      const [pick, opacity] = dialog.querySelectorAll("input");
      const out = dialog.querySelector("output")!;
      pick.value = color;
      opacity.value = String(alpha);
      const update = () =>
        (out.value =
          pick.value + (+opacity.value === 255 ? "" : hex(+opacity.value)));
      dialog.oninput = update;
      update();
      dialog.onclose = () => dialog.remove();
      dialog.onsubmit = (event) => {
        if (
          (event.submitter as HTMLButtonElement)?.value !== "ok" ||
          !el.isConnected ||
          view.state.readOnly ||
          view.state.sliceDoc(from, to) !== this.value
        )
          return;
        if (pick.value === color && +opacity.value === alpha) return;
        view.dispatch({
          changes: { from, to, insert: out.value },
          userEvent: "input",
        });
        queueMicrotask(() => view.focus());
      };
      document.body.append(dialog);
      dialog.showModal();
    };
    return el;
  }
}
const matcher = new MatchDecorator({
  regexp:
    /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})\b|\b(?:rgb|hsl)a?\([\d.,%+\s/deg-]+\)/gi,
  decorate(add, from, _to, [value]) {
    if (CSS.supports("color", value)) {
      add(from, from, Decoration.widget({ widget: new Swatch(value), side: -1 }));
    }
  },
});
export const picker = ViewPlugin.define(
  (view) => ({
    decorations: matcher.createDeco(view),
    update(update) {
      this.decorations = matcher.updateDeco(update, this.decorations);
    },
  }),
  { decorations: (v) => v.decorations },
);
