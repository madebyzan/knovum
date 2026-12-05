import { spawn } from "node:child_process";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../", import.meta.url));
const isWindows = process.platform === "win32";
const binDir = join(repository, "node_modules", ".bin");
const windowsShell = process.env.ComSpec || "cmd.exe";

function localBin(bin, ...args) {
  if (isWindows) return [windowsShell, ["/d", "/c", join("node_modules", ".bin", `${bin}.cmd`), ...args]];
  return [join(binDir, bin), args];
}

function runCommand([command, args]) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: repository, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
    child.on("error", (error) => resolve({ code: 1, output: String(error) }));
  });
}

async function stage(name, groups, { failFast = false } = {}) {
  const started = performance.now();
  const results = [];
  if (failFast) {
    for (const group of groups) {
      // Sequential on purpose: these share a target directory or large compiler heap.
      // eslint-disable-next-line no-await-in-loop
      const groupResults = await Promise.all(group.map(runCommand));
      results.push(...groupResults);
      if (groupResults.some(({ code }) => code !== 0)) break;
    }
  } else {
    for (const groupResults of await Promise.all(groups.map((group) => Promise.all(group.map(runCommand))))) {
      results.push(...groupResults);
    }
  }
  const failed = results.filter(({ code }) => code !== 0);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`${failed.length ? "FAIL" : " ok "}  ${name} (${seconds}s)`);
  if (failed.length) console.log(failed.map(({ output }) => output.trimEnd()).join("\n"));
  return failed.length === 0;
}

const cargo = (subcommand, ...args) => [
  "cargo",
  subcommand === "fmt"
    ? [subcommand, "--manifest-path", "src-tauri/Cargo.toml", ...args]
    : [subcommand, "--locked", "--manifest-path", "src-tauri/Cargo.toml", ...args],
];
const jscpd = (paths) =>
  localBin("jscpd", ...paths, "--min-lines", "6", "--min-tokens", "80", "--threshold", "1");

// Phased fail-fast scheduling keeps fast static gates first (so lint/format issues fail in seconds)
// and gives Vitest uncontended CPU after typecheck so time-sensitive tests stay fast and deterministic.
const webPhases = [
  [
    () => stage("lint", [[localBin("oxlint", ".")]]),
    () => stage("format", [[localBin("oxfmt", ".", "--check")]]),
    () =>
      stage("script tests", [
        [
          [process.execPath, ["--test", "cloudflare/analytics/test/index.test.mjs"]],
          [process.execPath, ["--test", "scripts/desktop/__tests__/*.test.mjs"]],
          [process.execPath, ["scripts/check-docs-links.mjs"]],
          [process.execPath, ["scripts/check-vue-sfc-size.mjs"]],
          [process.execPath, ["scripts/check-frontend-structure.mjs"]],
        ],
      ]),
    () => stage("duplicates", [[jscpd(["src"])]]),
  ],
  [
    () =>
      stage("typecheck", [
        [
          localBin("vue-tsc", "--noEmit"),
          localBin("vue-tsc", "--noEmit", "-p", "tsconfig.tests.json"),
          localBin("tsc", "--noEmit", "-p", "tsconfig.node.json"),
          localBin("tsc", "--noEmit", "-p", "tsconfig.e2e.json"),
        ],
      ]),
    () => stage("dependencies", [[localBin("depcruise", "--config", ".dependency-cruiser.cjs", "src")]]),
    () => stage("unused code", [[localBin("knip")]]),
  ],
  [() => stage("unit tests", [[localBin("vitest", "run")]])],
];

const rustPhases = [
  [
    () => stage("cargo fmt", [[cargo("fmt", "--all", "--", "--check")]]),
    () => stage("duplicates", [[jscpd(["src-tauri/src", "src-tauri/crates", "src-tauri/tools"])]]),
  ],
  [
    () =>
      stage(
        "cargo clippy + test",
        [
          [cargo("clippy", "--workspace", "--all-targets", "--", "-D", "warnings")],
          [cargo("test", "--workspace", "--lib", "--bins", "--tests")],
        ],
        { failFast: true },
      ),
  ],
];

const targets = { web: webPhases, rust: rustPhases };
const phases = targets[process.argv[2]];
if (!phases) {
  console.error("usage: node scripts/check.mjs <web|rust>");
  process.exit(2);
}

const started = performance.now();
let passed = true;
for (const phase of phases) {
  // eslint-disable-next-line no-await-in-loop
  const results = await Promise.all(phase.map((run) => run()));
  if (!results.every(Boolean)) {
    passed = false;
    break;
  }
}
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`${passed ? "all checks passed" : "checks failed"} in ${seconds}s`);
process.exit(passed ? 0 : 1);
