import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const root = new URL("../../../src-tauri/", import.meta.url);
const readConfig = (name) => JSON.parse(readFileSync(new URL(name, root), "utf8"));
const base = readConfig("tauri.conf.json");
const macos = readConfig("tauri.macos.conf.json");
const windows = readConfig("tauri.windows.conf.json");
const manifest = readFileSync(new URL("Cargo.toml", root), "utf8");
// Fail closed if the checked-in inline dependency declaration changes shape.
// This deliberately is not a general TOML parser or Tauri configuration loader.
const declaration = manifest.match(/^tauri\s*=\s*\{[^\n]*features\s*=\s*(\[[^\]]*\])/m);
assert.ok(declaration, "Expected the shared inline tauri dependency and its explicit features");
const features = new Set(JSON.parse(declaration[1]));

for (const [platform, override] of [
  ["linux", {}],
  ["macos", macos],
  ["windows", windows],
]) {
  test(`${platform}: configuration matches shared Cargo-managed features`, () => {
    const privateApi = override.app?.macOSPrivateApi ?? base.app.macOSPrivateApi ?? false;
    const assetProtocol =
      override.app?.security?.assetProtocol?.enable ?? base.app.security.assetProtocol.enable;
    assert.equal(privateApi, features.has("macos-private-api"));
    assert.equal(assetProtocol, features.has("protocol-asset"));
  });
}

test("macOS keeps its native overlay and hidden startup", () => {
  const window = macos.app.windows.find((entry) => entry.label === "main");
  assert.ok(window);
  assert.equal(window.decorations, true);
  assert.equal(window.titleBarStyle, "Overlay");
  assert.equal(window.transparent, true);
  assert.equal(window.visible, false);
});

test("Windows keeps its native caption and supported configuration", () => {
  const window = windows.app.windows.find((entry) => entry.label === "main");
  assert.ok(window);
  assert.equal(window.decorations, true);
  assert.equal(window.visible, false);
  assert.equal(Object.hasOwn(window, "noRedirectionBitmap"), false);
});

test("capability files and the enabled capability list stay in sync", () => {
  const directory = new URL("capabilities/", root);
  const identifiers = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(new URL(name, directory), "utf8")).identifier);
  assert.deepEqual(identifiers.toSorted(), base.app.security.capabilities.toSorted());
});

test("window, CSP, Cargo feature, and capability security invariants hold", () => {
  assert.equal(base.app.windows.length, 1);
  assert.equal(base.app.windows[0].label, "main");
  assert.equal(base.bundle.macOS.minimumSystemVersion, "14.0");
  assert.equal(features.has("devtools"), false);
  assert.equal(manifest.includes("tauri-plugin-sql"), false);

  const csp = base.app.security.csp ?? "";
  const connectSrc = csp.match(/connect-src[^;]*/u)?.[0] ?? "";
  const connectUrls = connectSrc.match(/\bhttps?:\/\/[^\s;]+|\bhttps:/gu) ?? [];
  const externalOrigins = connectUrls.filter(
    (entry) => entry !== "http://ipc.localhost" && entry !== "http://asset.localhost",
  );
  assert.deepEqual(externalOrigins, [], `CSP connect-src must not open external origins: ${connectSrc}`);

  const forbiddenPerm =
    /^(?:shell:|http:|websocket:|sql:|fs:default$|updater:|notification:default$|notification:allow-notify$|core:window:allow-set-progress-bar$)/u;
  const directory = new URL("capabilities/", root);
  for (const name of readdirSync(directory).filter((entry) => entry.endsWith(".json"))) {
    const raw = readFileSync(new URL(name, directory), "utf8");
    const cap = JSON.parse(raw);
    assert.equal(Object.hasOwn(cap, "remote"), false, `${name} must not declare remote capability access`);
    assert.equal(
      (cap.windows ?? []).includes("source-reader-web"),
      false,
      `${name} must never grant capabilities to source-reader-web`,
    );
    assert.equal(raw.includes("$HOME"), false, `${name} must not grant $HOME filesystem scope`);
    for (const perm of cap.permissions ?? []) {
      const id = typeof perm === "string" ? perm : perm.identifier;
      assert.equal(forbiddenPerm.test(id), false, `${name} grants forbidden capability permission "${id}"`);
    }
  }
});

test("publisher attribution, license copy, package pins, and deny.toml metadata stay consistent", () => {
  const repoRoot = new URL("../../../", import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL("package.json", repoRoot), "utf8"));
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
