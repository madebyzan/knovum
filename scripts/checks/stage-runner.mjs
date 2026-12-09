import { spawn } from "node:child_process";
import fs from "node:fs";
import path, { join } from "node:path";
import { performance } from "node:perf_hooks";

export function createRunner(repositoryRoot, { env = process.env } = {}) {
  const isWindows = process.platform === "win32";
  const binDir = join(repositoryRoot, "node_modules", ".bin");
  const windowsShell = process.env.ComSpec || "cmd.exe";

  function localBin(bin, ...args) {
    if (isWindows) return [windowsShell, ["/d", "/c", join("node_modules", ".bin", `${bin}.cmd`), ...args]];
    return [join(binDir, bin), args];
  }

  function collectNodeTests(roots) {
    const discovered = [];
    for (const rel of roots) {
      const abs = path.resolve(repositoryRoot, rel);
      if (!fs.existsSync(abs)) continue;
      if (fs.statSync(abs).isFile()) {
        discovered.push(rel);
        continue;
      }
      const stack = [abs];
      while (stack.length > 0) {
        const currentDir = stack.pop();
        for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
          const full = join(currentDir, entry.name);
          if (entry.isDirectory()) {
            if (entry.name !== "node_modules" && entry.name !== ".git") stack.push(full);
          } else if (entry.name.endsWith(".test.mjs")) {
            discovered.push(path.relative(repositoryRoot, full).split(path.sep).join("/"));
          }
        }
      }
    }
    return discovered.toSorted();
  }

  function execCommand(spec) {
    if (!Array.isArray(spec) || typeof spec[0] !== "string" || !Array.isArray(spec[1])) {
      throw new TypeError(`Expected [command, args[]] tuple, received: ${JSON.stringify(spec)}`);
    }
    const [command, args] = spec;
    return new Promise((resolve) => {
      const child = spawn(command, args, { cwd: repositoryRoot, env, stdio: ["ignore", "pipe", "pipe"] });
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

  async function runStage(name, commandGroups, { failFast = false } = {}) {
    const started = performance.now();
    const outcomes = [];
    if (failFast) {
      for (const group of commandGroups) {
        // oxlint-disable no-await-in-loop -- barrier: the next group must not launch before this one settles (clippy gates cargo test)
        const groupOutcomes = await Promise.all(group.map(execCommand));
        outcomes.push(...groupOutcomes);
        if (groupOutcomes.some(({ code }) => code !== 0)) break;
      }
    } else {
      const allGroupOutcomes = await Promise.all(
        commandGroups.map((group) => Promise.all(group.map(execCommand))),
      );
      for (const groupOutcomes of allGroupOutcomes) outcomes.push(...groupOutcomes);
    }
    const failed = outcomes.filter(({ code }) => code !== 0);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(`${failed.length === 0 ? " ok " : "FAIL"}  ${name} (${seconds}s)`);
    for (const { output } of failed) {
      if (output.trim()) console.log(output.trimEnd());
    }
    return failed.length === 0;
  }

  return { localBin, collectNodeTests, runStage, runPhases };
}

async function runPhases(phases) {
  const started = performance.now();
  let passed = true;
  for (const phase of phases) {
    // oxlint-disable no-await-in-loop -- barrier: expensive phases (typecheck, vitest) only run after cheap gates pass
    const stageStatuses = await Promise.all(phase.map((executeStage) => executeStage()));
    if (!stageStatuses.every(Boolean)) {
      passed = false;
      break;
    }
  }
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`${passed ? "all checks passed" : "checks failed"} in ${seconds}s`);
  return passed;
}
