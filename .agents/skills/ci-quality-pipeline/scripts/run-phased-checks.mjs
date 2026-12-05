import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export function resolveCommand(spec, root, platform = process.platform) {
  if (spec.localBin) {
    const args = spec.args ?? [];
    if (platform === "win32") {
      const shell = process.env.ComSpec || "cmd.exe";
      return [shell, ["/d", "/c", path.join("node_modules", ".bin", `${spec.localBin}.cmd`), ...args]];
    }
    return [path.join(root, "node_modules", ".bin", spec.localBin), args];
  }
  if (spec.node) {
    return [process.execPath, spec.node];
  }
  if (spec.cmd) {
    return [spec.cmd, spec.args ?? []];
  }
  throw new Error(`Invalid command spec: ${JSON.stringify(spec)}`);
}

function runCommand([command, args], cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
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

async function runStage(stageDef, root, dryRun) {
  const started = performance.now();
  const groups = stageDef.groups ?? [stageDef.commands ?? []];
  const resolvedGroups = groups.map((group) => group.map((spec) => resolveCommand(spec, root)));

  if (dryRun) {
    return { name: stageDef.name, passed: true, seconds: 0, commands: resolvedGroups, output: "" };
  }

  const results = [];
  if (stageDef.failFast) {
    for (const group of resolvedGroups) {
      // Sequential by design: stages with failFast share a build target or heavy compiler heap.
      const groupResults = await Promise.all(group.map((cmd) => runCommand(cmd, root)));
      results.push(...groupResults);
      if (groupResults.some(({ code }) => code !== 0)) break;
    }
  } else {
    const allGroups = await Promise.all(
      resolvedGroups.map((group) => Promise.all(group.map((cmd) => runCommand(cmd, root)))),
    );
    for (const groupResults of allGroups) results.push(...groupResults);
  }

  const failed = results.filter(({ code }) => code !== 0);
  const seconds = Number(((performance.now() - started) / 1000).toFixed(2));
  const output = failed.map(({ output: text }) => text.trimEnd()).filter(Boolean).join("\n");
  return { name: stageDef.name, passed: failed.length === 0, seconds, commands: resolvedGroups, output };
}

export async function runPhasedChecks({ root, phases, dryRun = false }) {
  const cwd = path.resolve(root ?? ".");
  const started = performance.now();
  const stageReports = [];
  let passed = true;

  for (const phase of phases) {
    const results = await Promise.all(phase.map((stageDef) => runStage(stageDef, cwd, dryRun)));
    stageReports.push(...results);
    if (!results.every((item) => item.passed)) {
      passed = false;
      break;
    }
  }

  const totalSeconds = Number(((performance.now() - started) / 1000).toFixed(2));
  return { passed, dryRun, totalSeconds, stages: stageReports };
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        config: { type: "string" },
        target: { type: "string" },
        "dry-run": { type: "boolean", default: false },
        format: { type: "string", default: "text" },
        help: { type: "boolean", default: false },
      },
      strict: true,
    }));
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
  if (values.help || !values.config || !values.target) {
    console.log("Usage: node run-phased-checks.mjs --config <file> --target <name> [--root <dir>] [--dry-run] [--format text|json]");
    process.exit(values.help ? 0 : 2);
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(path.resolve(values.root, values.config), "utf8"));
  } catch (error) {
    console.error(`Failed to read config: ${error.message}`);
    process.exit(2);
  }

  const phases = parsed.targets?.[values.target];
  if (!Array.isArray(phases)) {
    const names = Object.keys(parsed.targets ?? {}).join(", ") || "(none)";
    console.error(`Unknown target "${values.target}". Available targets: ${names}`);
    process.exit(2);
  }

  const report = await runPhasedChecks({ root: values.root, phases, dryRun: values["dry-run"] });
  if (values.format === "json") {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const stage of report.stages) {
      const status = report.dryRun ? "plan" : stage.passed ? " ok " : "FAIL";
      console.log(`${status}  ${stage.name} (${stage.seconds}s)`);
      if (stage.output) console.log(stage.output);
    }
    if (!report.dryRun) {
      console.log(`${report.passed ? "all checks passed" : "checks failed"} in ${report.totalSeconds}s`);
    }
  }
  process.exit(report.passed ? 0 : 1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await main();
