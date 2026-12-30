import { folderIcon } from "./material";
import { esc } from "./ui";
export function tree(items: { file: string; row: string }[]) {
  type Node = { children: Map<string, Node>; rows: string[] };
  const create = (): Node => ({ children: new Map(), rows: [] });
  const root = create();
  for (const { file, row } of items) {
    let node = root;
    for (const dir of file.split("/").slice(0, -1)) {
      if (!node.children.has(dir)) node.children.set(dir, create());
      node = node.children.get(dir)!;
    }
    node.rows.push(row);
  }
  function draw(node: Node): string {
    return (
      [...node.children]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, child]) => {
          while (child.rows.length === 0 && child.children.size === 1) {
            const [dir, next] = [...child.children][0];
            name += "/" + dir;
            child = next;
          }
          return (
            "<details open><summary>" +
            folderIcon(name) +
            " " +
            esc(name) +
            "</summary>" +
            draw(child) +
            "</details>"
          );
        })
        .join("") + node.rows.join("")
    );
  }
  return '<div class="tree">' + draw(root) + "</div>";
}
