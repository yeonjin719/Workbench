import theme from "./node_modules/material-icon-theme/dist/material-icons.json";
const files: Record<string, string> = theme.fileNames;
const suffixes: Record<string, string> = theme.fileExtensions;
const folders: Record<string, string> = theme.folderNames;
const expanded: Record<string, string> = theme.folderNamesExpanded;
const paths: Record<string, { iconPath: string }> = theme.iconDefinitions;
function image(id: string, cls = "") {
  const src = paths[id].iconPath.split("/").pop();
  return (
    '<img alt="" loading="lazy" width="17" height="17" class="material ' +
    cls +
    '" src="icons/' +
    src +
    '">'
  );
}
export function fileIcon(path: string) {
  const name = path.split("/").pop()!.toLowerCase();
  if (Object.hasOwn(files, name)) return image(files[name]);
  const parts = name.split(".");
  for (let i = 1; i < parts.length; i++) {
    const ext = parts.slice(i).join(".");
    if (Object.hasOwn(suffixes, ext)) return image(suffixes[ext]);
  }
  return image(theme.file);
}
export function folderIcon(path: string) {
  const name = path.split("/").pop()!.toLowerCase();
  return (
    image(
      Object.hasOwn(folders, name) ? folders[name] : theme.folder,
      "closed",
    ) +
    image(
      Object.hasOwn(expanded, name) ? expanded[name] : theme.folderExpanded,
      "opened",
    )
  );
}
