import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runTauriCommandsAudit } from "../scripts/audit-tauri-commands.mjs";
import { runTauriSecurityAudit } from "../scripts/audit-tauri-security.mjs";

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tauri-hardening-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("audit-tauri-security passes on hardened config and catches security regressions", () => {
  const cleanRoot = makeTempRepo({
    "src-tauri/tauri.conf.json": JSON.stringify({
      app: {
        security: {
          csp: "default-src 'self'; connect-src 'self' http://ipc.localhost http://asset.localhost",
          capabilities: ["default"],
        },
      },
    }),
    "src-tauri/capabilities/default.json": JSON.stringify({
      identifier: "default",
      windows: ["main"],
      permissions: ["core:default"],
    }),
    "src-tauri/Cargo.toml": '[dependencies]\ntauri = "2"\n[target.\'cfg(windows)\'.dependencies]\nwindows-sys = "0.60"\n',
  });

  const badRoot = makeTempRepo({
    "src-tauri/tauri.conf.json": JSON.stringify({
      app: {
        security: {
          csp: "default-src 'self'; connect-src 'self' https://evil.example.com",
          capabilities: ["default"],
        },
      },
    }),
    "src-tauri/capabilities/default.json": JSON.stringify({
      identifier: "default",
      remote: { urls: ["https://evil.example.com"] },
      windows: ["main", "reader-webview"],
      permissions: ["shell:allow-execute", { identifier: "fs:allow-read", allow: ["$HOME/**"] }],
    }),
    "src-tauri/capabilities/unlisted.json": JSON.stringify({
      identifier: "unlisted",
      windows: ["main"],
      permissions: [],
    }),
    "src-tauri/Cargo.toml": '[dependencies]\ntauri-plugin-sql = "2"\nwindows-sys = "0.60"\n',
  });

  try {
    assert.deepEqual(runTauriSecurityAudit({ root: cleanRoot }).findings, []);

    const bad = runTauriSecurityAudit({ root: badRoot, untrustedWebviews: ["reader-webview"] });
    const rules = new Set(bad.findings.map((f) => f.rule));
    assert.ok(rules.has("csp-external-connect-src"));
    assert.ok(rules.has("no-remote-capability"));
    assert.ok(rules.has("no-home-fs-scope"));
    assert.ok(rules.has("untrusted-webview-grant"));
    assert.ok(rules.has("forbidden-capability-permission"));
    assert.ok(rules.has("capability-list-sync"));
    assert.ok(rules.has("no-webview-sql-plugin"));
    assert.ok(rules.has("os-crate-target-gate"));
  } finally {
    fs.rmSync(cleanRoot, { recursive: true, force: true });
    fs.rmSync(badRoot, { recursive: true, force: true });
  }
});

test("audit-tauri-commands catches sync window mutations, bare id, compound names, and bloated handlers", () => {
  const longBody = Array.from({ length: 45 }, (_, i) => `    let v${i} = ${i};`).join("\n");
  const root = makeTempRepo({
    "src-tauri/src/commands.rs": [
      "#[tauri::command]",
      "pub async fn open_document(document_id: String) -> Result<(), String> {",
      "    win.show();",
      "    Ok(())",
      "}",
      "#[tauri::command]",
      "pub fn focus_and_show(id: String) -> Result<(), String> {",
      "    win.show();",
      "    Ok(())",
      "}",
      "#[tauri::command]",
      "pub async fn bloated_handler(item_id: String) -> Result<(), String> {",
      longBody,
      "    Ok(())",
      "}",
    ].join("\n"),
  });

  try {
    const result = runTauriCommandsAudit({ root, srcDir: "src-tauri/src", maxLines: 40 });
    assert.equal(result.checkedCommands, 3);
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("no-compound-command-name"));
    assert.ok(rules.has("no-bare-id-param"));
    assert.ok(rules.has("async-window-mutation"));
    assert.ok(rules.has("thin-tauri-command"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
