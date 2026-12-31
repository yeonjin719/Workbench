import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = path => readFileSync(path, "utf8");
const { version } = JSON.parse(read("package.json"));
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
const lock = JSON.parse(read("package-lock.json"));
assert.equal(lock.version, version);
assert.equal(lock.packages[""].version, version);
if (process.env.GITHUB_REF_TYPE === "tag") {
  assert.equal(process.env.GITHUB_REF_NAME, "v" + version);
}

for (const path of ["src-tauri/Cargo.toml", "src-tauri/Cargo.lock"]) {
  const source = read(path);
  const pattern = /(^name\s*=\s*"workbench"\nversion\s*=\s*")([^"]+)"/m;
  const match = source.match(pattern);
  assert.ok(match, "Missing workbench version in " + path);
  if (process.argv[2] === "--sync") {
    writeFileSync(path, source.replace(pattern, (_, prefix) => prefix + version + '"'));
  } else {
    assert.equal(match[2], version, path);
  }
}
if (process.argv[2] !== "--sync") console.log(version);
