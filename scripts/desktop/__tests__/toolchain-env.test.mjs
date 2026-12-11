import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  cargoEnvironment,
  readMacosDeploymentTarget,
  readRustToolchainChannel,
  uvEnvironment,
} from "../toolchain-env.mjs";

test("macOS deployment target and Cargo env derive from tauri.conf.json", () => {
  const root = mkdtempSync(join(tmpdir(), "knovum-macos-target-"));
  try {
    mkdirSync(join(root, "src-tauri"));
    writeFileSync(
      join(root, "src-tauri/tauri.conf.json"),
      JSON.stringify({ bundle: { macOS: { minimumSystemVersion: "14.0" } } }),
    );
    assert.equal(readMacosDeploymentTarget(root), "14.0");
    assert.equal(cargoEnvironment(root, { PATH: "/usr/bin" }, "darwin").MACOSX_DEPLOYMENT_TARGET, "14.0");
    assert.equal(
      cargoEnvironment(root, { MACOSX_DEPLOYMENT_TARGET: "15.0" }, "darwin").MACOSX_DEPLOYMENT_TARGET,
      "15.0",
    );
    assert.equal(
      Object.hasOwn(cargoEnvironment(root, { PATH: "/usr/bin" }, "linux"), "MACOSX_DEPLOYMENT_TARGET"),
      false,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("readRustToolchainChannel reads channel from rust-toolchain.toml", () => {
  const root = mkdtempSync(join(tmpdir(), "knovum-rust-toolchain-"));
  try {
    writeFileSync(join(root, "rust-toolchain.toml"), '[toolchain]\nchannel = "1.100.1"\n');
    assert.equal(readRustToolchainChannel(root), "1.100.1");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("uvEnvironment pins RUSTUP_TOOLCHAIN and selects x86_64 CPython on Apple Silicon cross-builds", () => {
  const root = mkdtempSync(join(tmpdir(), "knovum-uv-env-"));
  try {
    writeFileSync(join(root, "rust-toolchain.toml"), '[toolchain]\nchannel = "1.100.1"\n');

    const cross = uvEnvironment(
      { repository: root, targetTriple: "x86_64-apple-darwin" },
      {},
      "darwin",
      "arm64",
    );
    assert.equal(cross.UV_PYTHON_PREFERENCE, "only-managed");
    assert.equal(cross.UV_PYTHON, "cpython-3.11-macos-x86_64-none");
    assert.equal(cross.RUSTUP_TOOLCHAIN, "1.100.1");

    const explicitToolchain = uvEnvironment(
      { repository: root, targetTriple: "x86_64-apple-darwin" },
      { RUSTUP_TOOLCHAIN: "nightly" },
      "darwin",
      "arm64",
    );
    assert.equal(explicitToolchain.RUSTUP_TOOLCHAIN, "nightly");

    const nativeArm = uvEnvironment(
      { repository: root, targetTriple: "aarch64-apple-darwin" },
      {},
      "darwin",
      "arm64",
    );
    assert.equal(nativeArm.UV_PYTHON_PREFERENCE, "only-managed");
    assert.equal(nativeArm.RUSTUP_TOOLCHAIN, "1.100.1");
    assert.equal(Object.hasOwn(nativeArm, "UV_PYTHON"), false);

    const windows = uvEnvironment(
      { repository: root, targetTriple: "x86_64-pc-windows-msvc" },
      {},
      "win32",
      "x64",
    );
    assert.equal(windows.RUSTUP_TOOLCHAIN, "1.100.1");
    assert.equal(Object.hasOwn(windows, "UV_PYTHON"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
