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

test("audit-tauri-security accepts default Tauri 2 omitted capability list, official updater, and commented Cargo entries", () => {
  const cleanRoot = makeTempRepo({
    "src-tauri/tauri.conf.json": JSON.stringify({
      app: {
        security: {
          csp: "default-src 'self'; connect-src 'self' http://ipc.localhost http://asset.localhost",
        },
      },
    }),
    "src-tauri/capabilities/default.json": JSON.stringify({
      identifier: "default",
      windows: ["main"],
      permissions: ["core:default", "updater:default"],
    }),
    "src-tauri/Cargo.toml": [
      "[dependencies]",
      'tauri = "2"',
      "# tauri-plugin-sql is intentionally not used",
      "[target.'cfg(windows)'.dependencies]",
      'windows-sys = "0.60"',
    ].join("\n"),
  });

  try {
    assert.deepEqual(runTauriSecurityAudit({ root: cleanRoot }).findings, []);
  } finally {
    fs.rmSync(cleanRoot, { recursive: true, force: true });
  }
});

test("audit-tauri-security catches CSP外域, capability drift, forbidden perms, SQL plugin, and ungated OS crates", () => {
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
    fs.rmSync(badRoot, { recursive: true, force: true });
  }
});

test("audit-tauri-commands handles raw strings, char literals, lifetimes, doc comments, tuple params, and severity split", () => {
  const longBody = Array.from({ length: 45 }, (_, i) => `    let v${i} = ${i};`).join("\n");
  const root = makeTempRepo({
    "src-tauri/src/commands.rs": [
      "#[tauri::command]",
      "/// Calls fn decoy() inside doc comment; contains '{' and \".show()\".",
      "pub async fn open_document<'a>(pos: (i32, i32), document_id: &'a str) -> Result<(), String> {",
      '    let json = r#"{"open": "{", "call": ".show()"}"#;',
      "    let brace = '{';",
      "    win.show();",
      "    Ok(())",
      "}",
      "// #[tauri::command]",
      "// pub fn commented_out(id: String) { win.close(); }",
      "#[tauri::command]",
      "pub fn focus_and_show(pos: (i32, i32), id: String) -> Result<(), String> {",
      "    win.close();",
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
    const byRule = new Map(result.findings.map((f) => [f.rule, f]));
    assert.equal(byRule.get("async-window-mutation")?.severity, "error");
    assert.equal(byRule.get("thin-tauri-command")?.severity, "error");
    assert.equal(byRule.get("no-compound-command-name")?.severity, "warn");
    assert.equal(byRule.get("no-bare-id-param")?.severity, "warn");
    assert.equal(result.findings.some((f) => f.message.includes("open_document")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
