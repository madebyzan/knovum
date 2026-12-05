import { spawn } from "node:child_process";
import fs from "node:fs";
import path, { join } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const isWindows = process.platform === "win32";
const binDir = join(repository, "node_modules", ".bin");
const windowsShell = process.env.ComSpec || "cmd.exe";

function localBin(bin, ...args) {
  if (isWindows) return [windowsShell, ["/d", "/c", join("node_modules", ".bin", `${bin}.cmd`), ...args]];
  return [join(binDir, bin), args];
}

function collectNodeTests(roots) {
  const out = [];
  for (const rel of roots) {
    const abs = path.resolve(repository, rel);
    if (!fs.existsSync(abs)) continue;
    const stat = fs.statSync(abs);
    if (stat.isFile()) {
      out.push(rel);
      continue;
    }
    const stack = [abs];
    while (stack.length > 0) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "node_modules" && entry.name !== ".git") stack.push(full);
        } else if (entry.name.endsWith(".test.mjs")) {
          out.push(path.relative(repository, full).split(path.sep).join("/"));
        }
      }
    }
  }
  return out.sort();
}

function runCommand([command, args]) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: repository, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      output += chunk;
    });
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
    child.on("error", (error) => resolve({ code: 1, output: String(error) }));
  });
}

async function stage(name, groups, { failFast = false } = {}) {
  const started = performance.now();
  const results = [];
  if (failFast) {
    for (const group of groups) {
      const groupResults = await Promise.all(group.map(runCommand));
      results.push(...groupResults);
      if (groupResults.some(({ code }) => code !== 0)) break;
    }
  } else {
    const allGroups = await Promise.all(groups.map((group) => Promise.all(group.map(runCommand))));
    for (const groupResults of allGroups) results.push(...groupResults);
  }
  const failed = results.filter(({ code }) => code !== 0);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`${failed.length === 0 ? " ok " : "FAIL"}  ${name} (${seconds}s)`);
  for (const { output } of failed) {
    if (output.trim()) console.log(output.trimEnd());
  }
  return failed.length === 0;
}

const cargo = (subcommand, ...args) => [
  "cargo",
  subcommand === "fmt"
    ? [subcommand, "--manifest-path", "src-tauri/Cargo.toml", ...args]
    : [subcommand, "--locked", "--manifest-path", "src-tauri/Cargo.toml", ...args],
];

const jscpd = (paths) => localBin("jscpd", ...paths, "--min-lines", "6", "--min-tokens", "80", "--threshold", "1");

const nodeTestCmd = (roots) => [process.execPath, ["--test", ...collectNodeTests(roots)]];

const changedFlag = process.argv.includes("--changed");
const frontendAuditArgs = changedFlag
  ? ["scripts/checks/frontend-audit.mjs", "--changed"]
  : ["scripts/checks/frontend-audit.mjs"];

const fastPhase = [
  () => stage("lint", [[localBin("oxlint", ".")]]),
  () => stage("format", [[localBin("oxfmt", ".", "--check")]]),
  () =>
    stage("repo guards & node tests", [
      [
        [process.execPath, frontendAuditArgs],
        [process.execPath, ["scripts/checks/docs-integrity.mjs"]],
        nodeTestCmd([
          "cloudflare/analytics/test/index.test.mjs",
          "scripts/desktop/__tests__",
          "scripts/checks/tests",
          ".agents/skills",
        ]),
      ],
    ]),
];

const webPhases = [
  [...fastPhase, () => stage("duplicates", [[jscpd(["src"])]])],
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

const targets = {
  fast: [fastPhase],
  web: webPhases,
  rust: rustPhases,
  skills: [[() => stage("skill self-tests", [[nodeTestCmd([".agents/skills"])]])]],
};

const targetName = process.argv.slice(2).find((arg) => !arg.startsWith("-"));
const phases = targets[targetName];
if (!phases) {
  console.error("Usage: node scripts/checks/run.mjs <fast|web|rust|skills> [--changed]");
  process.exit(2);
}

const started = performance.now();
let passed = true;
for (const phase of phases) {
  const results = await Promise.all(phase.map((run) => run()));
  if (!results.every(Boolean)) {
    passed = false;
    break;
  }
}
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`${passed ? "all checks passed" : "checks failed"} in ${seconds}s`);
process.exit(passed ? 0 : 1);
