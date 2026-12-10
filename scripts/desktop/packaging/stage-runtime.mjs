import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { buildPythonAgent, verifyPythonAgentDistribution } from "../builders/python-agent.mjs";
import { signCompiledFiles, verifyCompiledFiles } from "./binary-inspection.mjs";
import { copyTree, sealResourceManifest, verifyResourceManifest } from "./resource-manifest.mjs";

function stageInferenceRuntime(repository, resourcesDirectory, options, sidecars, mode) {
  const inferenceDirectory = join(resourcesDirectory, "inference-runtime");
  copyTree(sidecars.inference, inferenceDirectory);
  const workerName =
    options.runtimePlatform === "windows-x64" ? "knovum-inference-worker.exe" : "knovum-inference-worker";
  mkdirSync(join(inferenceDirectory, "bin"), { recursive: true });
  copyFileSync(sidecars.worker, join(inferenceDirectory, "bin", workerName));
  chmodSync(join(inferenceDirectory, "bin", workerName), 0o755);
  if (options.runtimePlatform === "windows-x64") {
    const allowedSystemLibraries = join(repository, "src-tauri/build_support/windows-system-libraries.json");
    const qualificationScript = join(repository, "scripts/desktop/packaging/windows-qualification.cmake");
    execFileSync(
      "cmake",
      [
        `-DCMAKE_INSTALL_PREFIX=${inferenceDirectory}`,
        `-DALLOWED_SYSTEM_LIBRARIES=${allowedSystemLibraries}`,
        "-P",
        qualificationScript,
      ],
      { stdio: "inherit" },
    );
  }
  const librarySigning = signCompiledFiles(inferenceDirectory, options.runtimePlatform, mode);
  writeFileSync(join(inferenceDirectory, "build-evidence/signing.json"), JSON.stringify(librarySigning));
  const original = JSON.parse(
    readFileSync(join(sidecars.inference, "inference-runtime-manifest.json"), "utf8"),
  );
  return sealResourceManifest(inferenceDirectory, "inference-runtime-manifest.json", {
    target: options.runtimePlatform,
    onnxRuntime: original.onnxRuntime,
  });
}

function stageMediaRuntime(resourcesDirectory, options, sidecars, mode) {
  const mediaDirectory = join(resourcesDirectory, "bundled-runtime", options.runtimePlatform);
  copyTree(sidecars.media, mediaDirectory);
  signCompiledFiles(mediaDirectory, options.runtimePlatform, mode);
  return sealResourceManifest(mediaDirectory, "media-manifest.json", { target: options.runtimePlatform });
}

export function stageRuntimeResources(repository, options, sidecars) {
  const resourcesDirectory = join(repository, "src-tauri/resources");
  const mode = options.runtimePlatform.startsWith("macos-") ? "adhoc" : "unsigned";
  const inferenceManifest = stageInferenceRuntime(repository, resourcesDirectory, options, sidecars, mode);
  const mediaManifest = stageMediaRuntime(resourcesDirectory, options, sidecars, mode);
  const agentManifest = buildPythonAgent(repository, options, resourcesDirectory);
  return { inferenceManifest, mediaManifest, agentManifest };
}

export function verifyPackagedResources(resourcesDirectory, repository, context) {
  verifyResourceManifest(
    join(resourcesDirectory, "inference-runtime"),
    "inference-runtime-manifest.json",
    context.inferenceManifest,
  );
  verifyResourceManifest(
    join(resourcesDirectory, "bundled-runtime", context.runtimePlatform),
    "media-manifest.json",
    context.mediaManifest,
  );
  const agentDirectory = join(resourcesDirectory, "agent-runtime/knovum-agent");
  verifyPythonAgentDistribution(repository, agentDirectory, context);
  if (context.production) {
    for (const directory of [
      join(resourcesDirectory, "inference-runtime"),
      join(resourcesDirectory, "bundled-runtime", context.runtimePlatform),
      agentDirectory,
    ]) {
      verifyCompiledFiles(directory, context.runtimePlatform);
    }
  }
}
