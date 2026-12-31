import { syntaxTree } from "@codemirror/language";
import { hoverTooltip } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import type { Text } from "@codemirror/state";

function documentation(doc: Text, name: SyntaxNode) {
  const declaration = name.parent;
  if (!declaration) return;
  const outer =
    declaration.parent?.name === "ExportDeclaration"
      ? declaration.parent
      : declaration;
  const comment = outer.prevSibling;
  if (comment?.name !== "BlockComment") return;
  const raw = doc.sliceString(comment.from, comment.to);
  if (!raw.startsWith("/**") || !raw.endsWith("*/")) return;
  return raw
    .slice(3, -2)
    .replace(/^[ \t]*\* ?/gm, "")
    .trim();
}

export const jsDocHover = hoverTooltip(
  (view, pos, side) => {
    const tree = syntaxTree(view.state);
    const { doc } = view.state;
    const symbol = tree.resolveInner(pos, side);
    if (
      !/^(Variable|Type|Property)(Name|Definition)$|^JSXIdentifier$/.test(
        symbol.name,
      )
    )
      return null;
    const label = doc.sliceString(symbol.from, symbol.to);
    const matches: SyntaxNode[] = [];
    if (symbol.name.endsWith("Definition")) matches.push(symbol);
    else {
      const kind =
        symbol.name === "JSXIdentifier"
          ? "VariableDefinition"
          : symbol.name.replace("Name", "Definition");
      tree.iterate({
        enter(ref) {
          if (ref.name !== kind || doc.sliceString(ref.from, ref.to) !== label)
            return;
          const node = ref.node;
          if (kind !== "PropertyDefinition") {
            const scope = node.parent?.parent;
            if (
              scope &&
              /^(Block|FunctionDeclaration|ArrowFunction|MethodDeclaration|FunctionExpression)$/.test(
                scope.name,
              ) &&
              (pos < scope.from || pos > scope.to)
            )
              return;
          }
          matches.push(node);
        },
      });
    }
    if (matches.length !== 1) return null;
    const body = documentation(doc, matches[0]);
    if (!body) return null;
    return {
      pos: symbol.from,
      end: symbol.to,
      above: true,
      create() {
        const dom = document.createElement("div");
        dom.className = "jsDoc";
        const name = document.createElement("strong");
        name.textContent = label;
        dom.append(name, body);
        return { dom };
      },
    };
  },
  { hideOnChange: true },
);
