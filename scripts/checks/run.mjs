import { fileURLToPath } from "node:url";

import { cargoEnvironment } from "../desktop/toolchain-env.mjs";
import { createRunner } from "./stage-runner.mjs";

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
const { localBin, collectNodeTests, runStage, runPhases } = createRunner(repositoryRoot, {
  env: cargoEnvironment(repositoryRoot),
});

const cargo = (subcommand, ...args) => [
  "cargo",
  subcommand === "fmt"
    ? [subcommand, "--manifest-path", "src-tauri/Cargo.toml", ...args]
    : [subcommand, "--locked", "--manifest-path", "src-tauri/Cargo.toml", ...args],
];

const uv = (...args) => [
  "uv",
  ["run", "--project", "python", "--group", "quality", "--group", "packaging", "--locked", ...args],
];

const jscpd = (paths) =>
  localBin("jscpd", ...paths, "--min-lines", "6", "--min-tokens", "80", "--threshold", "1");
const nodeScript = (...args) => [process.execPath, args];
const nodeTests = (roots) => nodeScript("--test", ...collectNodeTests(roots));

const changedOnly = process.argv.includes("--changed");
const frontendAuditArgs = changedOnly
  ? ["scripts/checks/frontend-audit.mjs", "--changed"]
  : ["scripts/checks/frontend-audit.mjs"];

const fastPhase = [
  () => runStage("lint", [[localBin("oxlint", ".")]]),
  () => runStage("format", [[localBin("oxfmt", ".", "--check")]]),
  () =>
    runStage("repo guards & node tests", [
      [
        nodeScript(...frontendAuditArgs),
        nodeScript("scripts/checks/docs-integrity.mjs"),
        localBin("designmd", "lint", "--format", "text", "DESIGN.md"),
        nodeTests(["scripts"]),
      ],
    ]),
];

const typecheckStage = () =>
  runStage("typecheck", [
    [
      localBin("vue-tsc", "--noEmit"),
      localBin("vue-tsc", "--noEmit", "-p", "tsconfig.tests.json"),
      localBin("tsc", "--noEmit", "-p", "tsconfig.node.json"),
      localBin("tsc", "--noEmit", "-p", "tsconfig.e2e.json"),
      localBin("vue-tsc", "--noEmit", "-p", "browser-extension/tsconfig.json"),
    ],
  ]);

const contractsStage = () => runStage("contracts", [[nodeScript("scripts/contracts.mjs", "--check")]]);

const webPhases = [
  [...fastPhase, () => runStage("duplicates", [[jscpd(["src"])]])],
  [
    typecheckStage,
    () => runStage("dependencies", [[localBin("depcruise", "--config", ".dependency-cruiser.cjs", "src")]]),
    () => runStage("unused code", [[localBin("knip")]]),
  ],
  [() => runStage("unit tests", [[localBin("vitest", "run")]])],
];

const rustStaticPhases = [
  [
    () => runStage("cargo fmt", [[cargo("fmt", "--all", "--", "--check")]]),
    () => runStage("duplicates", [[jscpd(["src-tauri/src", "src-tauri/crates", "src-tauri/tools"])]]),
  ],
];

const rustNativePhases = [
  [
    () =>
      runStage(
        "cargo clippy + test",
        [
          [
            cargo(
              "clippy",
              "--workspace",
              "--exclude",
              "knovum-inference-worker",
              "--all-targets",
              "--",
              "-D",
              "warnings",
            ),
          ],
          [
            cargo(
              "test",
              "--workspace",
              "--exclude",
              "knovum-inference-worker",
              "--lib",
              "--bins",
              "--tests",
            ),
          ],
        ],
        { failFast: true },
      ),
  ],
];

const rustNativeAllPhases = [
  [
    () =>
      runStage(
        "cargo clippy + test (full workspace)",
        [
          [cargo("clippy", "--workspace", "--all-targets", "--", "-D", "warnings")],
          [cargo("test", "--workspace", "--lib", "--bins", "--tests")],
        ],
        { failFast: true },
      ),
  ],
];

const rustInferencePhases = [
  [
    () =>
      runStage(
        "cargo clippy + test (inference-worker)",
        [
          [cargo("clippy", "-p", "knovum-inference-worker", "--all-targets", "--", "-D", "warnings")],
          [cargo("test", "-p", "knovum-inference-worker", "--lib", "--bins", "--tests")],
        ],
        { failFast: true },
      ),
  ],
];

const rustTestPhases = [
  [
    () =>
      runStage("cargo test", [
        [cargo("test", "--workspace", "--exclude", "knovum-inference-worker", "--lib", "--bins", "--tests")],
      ]),
  ],
];

const rustPhases = [...rustStaticPhases, ...rustNativePhases];

const pythonPhases = [
  [
    () =>
      runStage("python lint & types", [
        [
          uv("ruff", "check", "python"),
          uv("ruff", "format", "--check", "python"),
          uv(
            "mypy",
            "--config-file",
            "python/pyproject.toml",
            "python/src",
            "python/packaging",
            "python/contracts",
          ),
        ],
      ]),
  ],
  [() => runStage("python tests", [[uv("pytest", "python/tests")]])],
];

const e2eBuildPhases = [
  [() => runStage("e2e web bundle", [[localBin("vite", "build", "--mode", "e2e")]])],
  [
    () =>
      runStage("e2e native bundle", [
        [
          nodeScript(
            "scripts/desktop/cli.mjs",
            "build",
            "--debug",
            "--no-bundle",
            "--features",
            "e2e",
            "--config",
            "src-tauri/tauri.e2e.conf.json",
          ),
        ],
      ]),
  ],
];

const targets = {
  fast: [fastPhase],
  web: webPhases,
  rust: rustPhases,
  "rust-static": rustStaticPhases,
  "rust-native": rustNativePhases,
  "rust-native-all": rustNativeAllPhases,
  "rust-inference": rustInferencePhases,
  "rust-test": rustTestPhases,
  python: pythonPhases,
  typecheck: [[typecheckStage]],
  "e2e-build": e2eBuildPhases,
  e2e: [...e2eBuildPhases, [() => runStage("e2e suite", [[localBin("wdio", "run", "wdio.conf.ts")]])]],
  all: [[contractsStage], ...webPhases, ...rustPhases, ...pythonPhases],
};

const targetName = process.argv.slice(2).find((arg) => !arg.startsWith("-"));
const phases = targets[targetName];
if (!phases) {
  console.error(
    "Usage: node scripts/checks/run.mjs <all|fast|web|rust|rust-static|rust-native|rust-native-all|rust-inference|rust-test|python|typecheck|e2e-build|e2e> [--changed]",
  );
  process.exit(2);
}

const passed = await runPhases(phases);
process.exit(passed ? 0 : 1);
