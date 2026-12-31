// Build the real desktop frontend without the native Tauri bridge.
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  cpSync,
  existsSync,
} from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
const rev = "f9c2a574da06a2c1532d2154058001bc25a6de30";
const cwd = resolve(".preview", rev);
const out = resolve("public/workbench");
mkdirSync(cwd, { recursive: true });
mkdirSync(out, { recursive: true });
if (!existsSync(cwd + "/app.ts")) {
  // Production checkouts may contain only main. Fetch the pinned public
  // revision in an isolated directory without touching the developer's refs.
  let root = resolve("..");
  if (
    spawnSync("git", ["-C", root, "cat-file", "-e", rev + "^{commit}"])
      .status !== 0
  ) {
    root = resolve(".preview", "source");
    execFileSync("git", ["init", "--quiet", root]);
    execFileSync("git", [
      "-C",
      root,
      "fetch",
      "--depth=1",
      "--no-tags",
      "https://github.com/yeonjin719/Workbench.git",
      rev,
    ]);
  }
  const archive = execFileSync(
    "git",
    [
      "-C",
      root,
      "archive",
      rev,
      "*.ts",
      "style.css",
      "index.html",
      "src-tauri/icons/brand.png",
      "package.json",
      "package-lock.json",
    ],
    { maxBuffer: 16e6 },
  );
  execFileSync("tar", ["-xf", "-"], { cwd, input: archive });
}
if (!existsSync(cwd + "/node_modules/esbuild"))
  execFileSync("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd,
    stdio: "inherit",
  });
const { buildSync } = createRequire(cwd + "/package.json")("esbuild");
const adapter = resolve("demo/bridge.js");
buildSync({
  absWorkingDir: cwd,
  entryPoints: ["app.ts"],
  outfile: out + "/app.js",
  bundle: true,
  minify: true,
  legalComments: "external",
  alias: Object.fromEntries(
    ["core", "window", "event"].map((name) => [
      "@tauri-apps/api/" + name,
      adapter,
    ]),
  ),
  banner: { js: readFileSync("demo/storage.js", "utf8") },
});
const html = readFileSync(cwd + "/index.html", "utf8");
writeFileSync(
  out + "/index.html",
  html.replace(
    "<head>",
    `<head><meta name="robots" content="noindex, nofollow"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; base-uri 'none'; form-action 'none'">`,
  ),
);
cpSync(cwd + "/src-tauri/icons/brand.png", out + "/brand.png");
const theme = cwd + "/node_modules/material-icon-theme";
cpSync(theme + "/icons", out + "/icons", { recursive: true });
cpSync(theme + "/LICENSE", out + "/material-license.txt");
