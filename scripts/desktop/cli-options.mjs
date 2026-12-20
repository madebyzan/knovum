import { parseArgs } from "node:util";

export const RUNTIME_PLATFORMS = {
  "x86_64-apple-darwin": "macos-x64",
  "aarch64-apple-darwin": "macos-arm64",
  "x86_64-pc-windows-msvc": "windows-x64",
  "x86_64-unknown-linux-gnu": "linux-x64",
};

function resolveHostTriple() {
  const pair = `${process.platform}-${process.arch}`;
  const triple = {
    "darwin-x64": "x86_64-apple-darwin",
    "darwin-arm64": "aarch64-apple-darwin",
    "win32-x64": "x86_64-pc-windows-msvc",
    "linux-x64": "x86_64-unknown-linux-gnu",
  }[pair];
  if (!triple) throw new Error(`Unsupported desktop host: ${pair}`);
  return triple;
}

function validateProfile(args, command, profile, production) {
  if (production && profile !== "release") throw new Error("Production requires the release profile");
  if (command === "dev" && (args.includes("--release") || profile === "release"))
    throw new Error("Use package for distribution profiles; desktop:dev owns the editable environment");
}

function parseRawFlags(args) {
  const { values } = parseArgs({
    args,
    strict: false,
    allowPositionals: true,
    options: {
      target: { type: "string", short: "t" },
      profile: { type: "string" },
      debug: { type: "boolean", short: "d" },
      bundles: { type: "string", short: "b" },
      "no-bundle": { type: "boolean" },
      release: { type: "boolean" },
      "skip-deps": { type: "boolean" },
    },
  });
  for (const name of ["target", "profile", "bundles"]) {
    if (values[name] !== undefined && (typeof values[name] !== "string" || !values[name]))
      throw new Error(`--${name} requires a value`);
  }
  for (const name of ["debug", "no-bundle", "release", "skip-deps"]) {
    if (values[name] !== undefined && typeof values[name] !== "boolean")
      throw new Error(`--${name} does not accept a value`);
  }
  return values;
}

function stripOwnedFlag(args, flag) {
  const index = args.indexOf(flag);
  if (index !== -1) args.splice(index, 1);
}

function resolveProfile(values, command) {
  return values.profile ?? (values.debug || command === "dev" ? "dev" : "release");
}

function validateTargetHost(targetTriple, hostTriple) {
  const macosCrossCompile = hostTriple === "aarch64-apple-darwin" && targetTriple === "x86_64-apple-darwin";
  if (targetTriple !== hostTriple && !macosCrossCompile)
    throw new Error("Agent distributions must be built on their native target host");
}

export function lockedRunnerArguments(args) {
  if (args.includes("--locked")) return args;
  return [...args, ...(args.includes("--") ? [] : ["--"]), "--locked"];
}

export function parseDesktopOptions(input, command, hostTriple = resolveHostTriple()) {
  const args = [...input];
  const values = parseRawFlags(args);
  const production = command === "build" && values.release === true;
  if (production) stripOwnedFlag(args, "--release");
  const skipDeps = values["skip-deps"] === true;
  if (skipDeps) {
    if (command !== "dev") throw new Error("--skip-deps is only supported for desktop:dev");
    stripOwnedFlag(args, "--skip-deps");
  }
  const profile = resolveProfile(values, command);
  validateProfile(args, command, profile, production);
  const explicitTarget = values.target;
  const targetTriple = explicitTarget ?? hostTriple;
  validateTargetHost(targetTriple, hostTriple);
  return {
    args,
    profile,
    production,
    skipDeps,
    targetTriple,
    runtimePlatform: RUNTIME_PLATFORMS[targetTriple],
    explicitTarget: Boolean(explicitTarget),
    bundle: !values["no-bundle"] && values.bundles !== "none",
    bundles: values.bundles?.split(","),
  };
}
