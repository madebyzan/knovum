import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { signCompiledFiles } from "../packaging/binary-inspection.mjs";
import { uvEnvironment } from "../toolchain-env.mjs";

function runUv(repository, args, options, env = process.env) {
  execFileSync("uv", ["run", "--project", "python", "--group", "packaging", "--locked", ...args], {
    cwd: repository,
    stdio: "inherit",
    env: uvEnvironment(options, env),
  });
}

export function syncPythonEnvironment(repository, options) {
  execFileSync("uv", ["sync", "--project", "python", "--locked"], {
    cwd: repository,
    stdio: "inherit",
    env: uvEnvironment(options),
  });
}

export function buildPythonAgent(repository, options, resourcesDirectory) {
  runUv(
    repository,
    [
      "pyinstaller",
      "--noconfirm",
      "--distpath",
      "src-tauri/resources/agent-runtime",
      "--workpath",
      "python/.build/pyinstaller",
      "python/packaging/agent.spec",
    ],
    options,
    { ...process.env, APPLE_SIGNING_IDENTITY: options.production ? process.env.APPLE_SIGNING_IDENTITY : "" },
  );
  const agentDirectory = join(resourcesDirectory, "agent-runtime/knovum-agent");
  const mode = options.runtimePlatform.startsWith("macos-") ? "adhoc" : "unsigned";
  if (options.runtimePlatform === "windows-x64") {
    signCompiledFiles(agentDirectory, options.runtimePlatform, mode);
  }
  runUv(
    repository,
    [
      "python",
      "python/packaging/distribution.py",
      "--root",
      agentDirectory,
      "--target",
      options.runtimePlatform,
    ],
    options,
  );
  const executableName = options.runtimePlatform === "windows-x64" ? "knovum-agent.exe" : "knovum-agent";
  runUv(repository, ["python", "python/packaging/smoke.py", join(agentDirectory, executableName)], options);
  return readFileSync(join(agentDirectory, "agent-manifest.json"));
}

export function verifyPythonAgentDistribution(repository, agentDirectory, options) {
  // The trusted manifest is a build input outside the package being verified.
  runUv(
    repository,
    [
      "python",
      "python/packaging/distribution.py",
      "--root",
      agentDirectory,
      "--verify-against",
      join(repository, "src-tauri/resources/agent-runtime/knovum-agent/agent-manifest.json"),
    ],
    options,
  );
  if (!readFileSync(join(agentDirectory, "agent-manifest.json")).equals(options.agentManifest)) {
    throw new Error("Packaged Agent manifest differs from the controlled build");
  }
}
