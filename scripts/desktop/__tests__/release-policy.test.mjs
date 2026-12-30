import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  httpsUrl,
  macosArchitecture,
  platformSigningConfiguration,
  publicKey,
  readVersion,
  registryPublicKey,
  stableVersion,
  updaterConfiguration,
  validateReleaseArguments,
  validateReleaseTag,
} from "../packaging/release-policy.mjs";

const record = Buffer.alloc(42);
record.write("Ed");
const key = Buffer.from(`untrusted comment: test public key\n${record.toString("base64")}\n`).toString(
  "base64",
);
const rawEd25519Pubkey = Buffer.alloc(32, 7).toString("base64");
const spkiEd25519Pubkey = Buffer.concat([
  Buffer.from("302a300506032b6570032100", "hex"),
  Buffer.alloc(32, 9),
]).toString("base64");
const valid = {
  KNOVUM_UPDATER_ENDPOINT: "https://updates.example.test/stable.json",
  KNOVUM_UPDATER_PUBKEY: key,
  KNOVUM_REGISTRY_PUBLIC_KEY: rawEd25519Pubkey,
  TAURI_SIGNING_PRIVATE_KEY: "test-only-private-key-path",
};

test("release configuration embeds public verification configuration, never signing secrets", () => {
  const config = updaterConfiguration(valid);
  assert.deepEqual(config, {
    pubkey: key,
    endpoints: [valid.KNOVUM_UPDATER_ENDPOINT],
    windows: { installMode: "passive" },
  });
  assert.ok(!JSON.stringify(config).includes(valid.TAURI_SIGNING_PRIVATE_KEY));
});

test("all release credentials/configuration are required; no disabled release fallback", () => {
  for (const name of Object.keys(valid))
    assert.throws(() => updaterConfiguration({ ...valid, [name]: " " }), /required/);
});

test("updater URLs cannot be insecure, credential-bearing or temporary signed URLs", () => {
  for (const url of [
    "http://example.test/u.json",
    "https://user:secret@example.test/u.json",
    "https://example.test/u.json?token=secret",
    "https://example.test/u.json#fragment",
    "file:///tmp/u.json",
  ]) {
    assert.throws(() => httpsUrl(url, "endpoint"));
  }
  assert.equal(
    httpsUrl("https://raw.githubusercontent.com/a/b/main/channels/stable.json", "endpoint").protocol,
    "https:",
  );
});

test("public key validation rejects paths, malformed encodings and non-key material", () => {
  for (const value of ["/tmp/key.pub", "not-base64", "", Buffer.from("a private key").toString("base64")])
    assert.throws(() => publicKey(value));
  assert.equal(publicKey(key), key);
});

test("registry public key validation requires canonical 32-byte raw or 44-byte SPKI Ed25519 base64", () => {
  assert.equal(registryPublicKey(rawEd25519Pubkey), rawEd25519Pubkey);
  assert.equal(registryPublicKey(spkiEd25519Pubkey), spkiEd25519Pubkey);
  for (const bad of [
    "",
    "   ",
    "not-base64!!!",
    Buffer.alloc(31, 1).toString("base64"),
    Buffer.alloc(44, 2).toString("base64"),
  ]) {
    assert.throws(() => registryPublicKey(bad));
  }
});

test("stable versions exclude prereleases and ambiguous numeric forms", () => {
  assert.equal(stableVersion("1.2.3"), "1.2.3");
  for (const version of ["v1.0.0", "1.0.0-beta", "01.0.0", "1.0", "1.0.0+build"])
    assert.throws(() => stableVersion(version));
});

test("Tauri and release metadata use package.json as the application version source", () => {
  const root = mkdtempSync(join(tmpdir(), "knovum-release-"));
  try {
    mkdirSync(join(root, "src-tauri"));
    writeFileSync(join(root, "package.json"), JSON.stringify({ version: "1.2.3" }));
    writeFileSync(join(root, "src-tauri/tauri.conf.json"), JSON.stringify({ version: "../package.json" }));
    assert.equal(readVersion(root), "1.2.3");
    writeFileSync(join(root, "package.json"), JSON.stringify({ version: "1.2.4" }));
    assert.equal(readVersion(root), "1.2.4");
    writeFileSync(join(root, "src-tauri/tauri.conf.json"), JSON.stringify({ version: "1.2.4" }));
    assert.throws(() => readVersion(root), /version source/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("release builds reject switches that bypass signing or inject unrelated configuration", () => {
  validateReleaseArguments(["--target", "aarch64-apple-darwin", "--bundles", "app,dmg"]);
  validateReleaseArguments(["--config", "src-tauri/tauri.release.conf.json"]);
  for (const args of [
    ["--config", "src-tauri/tauri.release.conf.json", "--config", "other.json"],
    ["--debug"],
    ["--config", "other.json"],
    ["--no-sign"],
    ["--target"],
    ["--bundles", "app", "--bundles", "dmg"],
  ]) {
    assert.throws(() => validateReleaseArguments(args));
  }
});

test("production packaging requires an explicit platform signing policy", () => {
  assert.deepEqual(platformSigningConfiguration("macos-arm64"), { macOS: { signingIdentity: "-" } });
  assert.deepEqual(platformSigningConfiguration("macos-x64"), { macOS: { signingIdentity: "-" } });
  assert.deepEqual(platformSigningConfiguration("windows-x64"), {});
  assert.throws(() => platformSigningConfiguration("linux-x64"), /Unsupported/);
  assert.throws(() => platformSigningConfiguration("windows-arm64"), /Unsupported/);
});

test("a release tag must match the stable package version", () => {
  const root = mkdtempSync(join(tmpdir(), "knovum-release-"));
  try {
    mkdirSync(join(root, "src-tauri"));
    writeFileSync(join(root, "package.json"), JSON.stringify({ version: "1.2.3" }));
    writeFileSync(join(root, "src-tauri/tauri.conf.json"), JSON.stringify({ version: "../package.json" }));

    assert.equal(validateReleaseTag(root, "v1.2.3"), "1.2.3");
    assert.throws(() => validateReleaseTag(root, "v1.2.4"), /version differ/);
    assert.throws(() => validateReleaseTag(root, "1.2.3"), /version differ/);
    assert.throws(() => validateReleaseTag(root, ""), /Release tag is required/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("macOS package targets map to the Mach-O architecture every executable must carry", () => {
  assert.equal(macosArchitecture("macos-x64"), "x86_64");
  assert.equal(macosArchitecture("macos-arm64"), "arm64");
  assert.throws(() => macosArchitecture("windows-x64"), /Unsupported macOS package target/);
});
