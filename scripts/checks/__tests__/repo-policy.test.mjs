import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const repoRoot = new URL("../../../", import.meta.url);

test("publisher attribution, license copy, package pins, and deny.toml metadata stay consistent", () => {
  const pkg = JSON.parse(readFileSync(new URL("package.json", repoRoot), "utf8"));
  const base = JSON.parse(readFileSync(new URL("src-tauri/tauri.conf.json", repoRoot), "utf8"));
  const manifest = readFileSync(new URL("src-tauri/Cargo.toml", repoRoot), "utf8");
  const authorsMatch = manifest.match(/^authors\s*=\s*\["([^"]+)"\]/m);
  assert.ok(authorsMatch);
  assert.equal(pkg.author, authorsMatch[1]);
  assert.equal(pkg.author, base.bundle.publisher);

  const rootLicense = readFileSync(new URL("LICENSE", repoRoot));
  const pythonLicense = readFileSync(new URL("python/LICENSE", repoRoot));
  assert.equal(Buffer.compare(rootLicense, pythonLicense), 0, "python/LICENSE must match root LICENSE");

  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const banned of [
    "eslint",
    "prettier",
    "biome",
    "@biomejs/biome",
    "stylelint",
    "lowlight",
    "highlight.js",
    "pica",
    "@tiptap/extension-drag-handle-vue-3",
  ]) {
    assert.equal(Object.hasOwn(allDeps, banned), false, `Forbidden package "${banned}" in package.json`);
  }

  for (const exactPkg of [
    "konva",
    "vue-konva",
    "mediabunny",
    "mermaid",
    "shiki",
    "katex",
    "docx-preview",
    "pdfjs-dist",
  ]) {
    const spec = pkg.dependencies[exactPkg];
    assert.ok(spec && !/^[\^~]/u.test(spec), `${exactPkg} must be exact-pinned (found ${spec})`);
  }

  const tiptapVersions = new Set(
    Object.entries(pkg.dependencies)
      .filter(([name]) => name.startsWith("@tiptap/"))
      .map(([, version]) => version),
  );
  assert.equal(
    tiptapVersions.size,
    1,
    `All @tiptap/* packages must share one exact version: ${[...tiptapVersions]}`,
  );
  assert.equal(/^[\^~]/u.test([...tiptapVersions][0]), false, "@tiptap/* packages must be exact-pinned");

  const deny = readFileSync(new URL("deny.toml", repoRoot), "utf8");
  const ignoreBlock = deny.match(/ignore\s*=\s*\[([\s\S]*?)\]/u)?.[1] ?? "";
  assert.equal(
    /^\s*"RUSTSEC-/mu.test(ignoreBlock),
    false,
    "Every deny.toml advisory ignore must include a reason",
  );
});
