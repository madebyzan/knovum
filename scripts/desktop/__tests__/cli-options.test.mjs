import assert from "node:assert/strict";
import { test } from "node:test";

import { parseDesktopOptions } from "../cli-options.mjs";

const parseOnMacIntel = (args, command) => parseDesktopOptions(args, command, "x86_64-apple-darwin");
const parseOnLinux = (args, command) => parseDesktopOptions(args, command, "x86_64-unknown-linux-gnu");

test("Cargo profile follows Tauri debug and custom profile options", () => {
  assert.equal(parseOnMacIntel(["--debug"], "build").profile, "dev");
  assert.equal(parseOnMacIntel(["--profile", "debugging"], "build").profile, "debugging");
  assert.equal(parseOnMacIntel([], "build").profile, "release");
  assert.equal(parseOnMacIntel([], "dev").profile, "dev");
});

test("production is explicit and cannot silently use a debug profile", () => {
  const options = parseOnMacIntel(["--release", "--no-bundle"], "build");
  assert.equal(options.production, true);
  assert.equal(options.bundle, false);
  assert.deepEqual(options.args, ["--no-bundle"]);
  assert.throws(() => parseOnMacIntel(["--release", "--debug"], "build"), /release profile/);
  assert.throws(() => parseOnMacIntel(["--profile"], "build"), /value/);
  assert.throws(() => parseOnMacIntel(["--release=true"], "build"), /does not accept/);
});

test("--skip-deps is allowed only for desktop:dev and stripped from Tauri CLI args", () => {
  const devOptions = parseOnMacIntel(["--skip-deps"], "dev");
  assert.equal(devOptions.skipDeps, true);
  assert.deepEqual(devOptions.args, []);
  assert.throws(() => parseOnMacIntel(["--skip-deps"], "build"), /only supported for desktop:dev/);
});

test("vendor target and debug aliases keep the Cargo and Tauri profiles aligned", () => {
  const options = parseDesktopOptions(["-d", "--target=x86_64-apple-darwin"], "build", "x86_64-apple-darwin");
  assert.equal(options.profile, "dev");
  assert.equal(options.explicitTarget, true);
  const cross = parseDesktopOptions(
    ["--release", "--target=x86_64-apple-darwin"],
    "build",
    "aarch64-apple-darwin",
  );
  assert.equal(cross.runtimePlatform, "macos-x64");
  assert.equal(cross.targetTriple, "x86_64-apple-darwin");
  assert.equal(cross.explicitTarget, true);
  assert.throws(
    () => parseDesktopOptions(["-t", "aarch64-apple-darwin"], "build", "x86_64-apple-darwin"),
    /native target host/,
  );
});

test("Linux hosts resolve to the Linux runtime and preserve AppImage bundle selection", () => {
  const options = parseOnLinux(["--release", "--bundles", "appimage"], "build");
  assert.equal(options.targetTriple, "x86_64-unknown-linux-gnu");
  assert.equal(options.runtimePlatform, "linux-x64");
  assert.deepEqual(options.bundles, ["appimage"]);
  assert.equal(options.production, true);
});
