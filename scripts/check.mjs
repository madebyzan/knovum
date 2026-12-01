import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../", import.meta.url));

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
      // Sequential on purpose: these share a target directory and short-circuit on failure.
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

const pnpmExec = (bin, ...args) => ["pnpm", ["exec", bin, ...args]];
const cargo = (subcommand, ...args) => [
  "cargo",
  subcommand === "fmt"
    ? [subcommand, "--manifest-path", "src-tauri/Cargo.toml", ...args]
    : [subcommand, "--locked", "--manifest-path", "src-tauri/Cargo.toml", ...args],
];
const jscpd = (paths) =>
  pnpmExec("jscpd", ...paths, "--min-lines", "6", "--min-tokens", "80", "--threshold", "1");

const webStages = [
  () =>
    stage("typecheck", [
      [pnpmExec("vue-tsc", "--noEmit")],
      [pnpmExec("vue-tsc", "--noEmit", "-p", "tsconfig.tests.json")],
      [pnpmExec("tsc", "--noEmit", "-p", "tsconfig.node.json")],
      [pnpmExec("tsc", "--noEmit", "-p", "tsconfig.e2e.json")],
    ]),
  () => stage("lint", [[pnpmExec("oxlint", ".")]]),
  () => stage("dependencies", [[pnpmExec("depcruise", "--config", ".dependency-cruiser.cjs", "src")]]),
  () => stage("unit tests", [[pnpmExec("vitest", "run")]]),
  () =>
    stage("script tests", [
      [
        ["node", ["--test", "cloudflare/analytics/test/index.test.mjs"]],
        ["node", ["--test", "scripts/desktop/__tests__/*.test.mjs"]],
      ],
    ]),
  () => stage("unused code", [[pnpmExec("knip")]]),
  () => stage("duplicates", [[jscpd(["src"])]]),
  () => stage("format", [[pnpmExec("oxfmt", ".", "--check")]]),
];

const rustStages = [
  () => stage("cargo fmt", [[cargo("fmt", "--all", "--", "--check")]]),
  () =>
    stage(
      "cargo test + clippy",
      [
        [cargo("test", "--workspace")],
        [cargo("clippy", "--workspace", "--all-targets", "--", "-D", "warnings")],
      ],
      { failFast: true },
    ),
  () => stage("duplicates", [[jscpd(["src-tauri/src", "src-tauri/crates", "src-tauri/tools"])]]),
];

const targets = { web: webStages, rust: rustStages };
const stages = targets[process.argv[2]];
if (!stages) {
  console.error("usage: node scripts/check.mjs <web|rust>");
  process.exit(2);
}
const started = performance.now();
const passed = (await Promise.all(stages.map((run) => run()))).every(Boolean);
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`${passed ? "all checks passed" : "checks failed"} in ${seconds}s`);
process.exit(passed ? 0 : 1);
