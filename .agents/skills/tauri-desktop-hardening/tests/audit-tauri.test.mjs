import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { runTauriCommandsAudit } from "../scripts/audit-tauri-commands.mjs";
import { runTauriSecurityAudit } from "../scripts/audit-tauri-security.mjs";

const commandsScript = fileURLToPath(new URL("../scripts/audit-tauri-commands.mjs", import.meta.url));
const securityScript = fileURLToPath(new URL("../scripts/audit-tauri-security.mjs", import.meta.url));

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tauri-hardening-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("audit-tauri-security accepts default Tauri 2 omitted capability list, object CSP, official updater, and commented Cargo entries", () => {
  const cleanRoot = makeTempRepo({
    "src-tauri/tauri.conf.json": JSON.stringify({
      app: {
        security: {
          csp: {
            "default-src": "'self'",
            "connect-src": ["'self'", "http://ipc.localhost", "http://asset.localhost"],
          },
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

test("audit-tauri-security catches disabled/null CSP, object CSP external origins, Cargo subtable OS crates, and capability regressions", () => {
  const nullCspRoot = makeTempRepo({
    "src-tauri/tauri.conf.json": JSON.stringify({
      app: { security: { csp: null } },
    }),
  });

  const badRoot = makeTempRepo({
    "src-tauri/tauri.conf.json": JSON.stringify({
      app: {
        security: {
          csp: {
            "default-src": "'self'",
            "connect-src": ["'self'", "https://evil.example.com"],
          },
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
    "src-tauri/Cargo.toml": [
      "[dependencies]",
      'tauri-plugin-sql = "2"',
      "[dependencies.windows-sys]",
      'version = "0.60"',
    ].join("\n"),
  });

  try {
    const nullRes = runTauriSecurityAudit({ root: nullCspRoot });
    assert.ok(nullRes.findings.some((f) => f.rule === "csp-disabled"));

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

    const badFmt = spawnSync(process.execPath, [securityScript, "--root", badRoot, "--format", "yaml"], {
      encoding: "utf8",
    });
    assert.equal(badFmt.status, 2);
  } finally {
    fs.rmSync(nullCspRoot, { recursive: true, force: true });
    fs.rmSync(badRoot, { recursive: true, force: true });
  }
});

test("audit-tauri-commands catches WebviewWindowBuilder and window mutations, ignores non-window .close(), and supports --config", () => {
  const longBody = Array.from({ length: 45 }, (_, i) => `    let v${i} = ${i};`).join("\n");
  const root = makeTempRepo({
    "tauri-guard.json": JSON.stringify({ tauriCommands: { srcDir: "src-tauri/src", maxLines: 40 } }),
    "src-tauri/src/commands.rs": [
      "#[tauri::command]",
      "/// Calls fn decoy() inside doc comment; contains '{' and \".show()\".",
      "pub async fn open_document<'a>(pos: (i32, i32), document_id: &'a str) -> Result<(), String> {",
      '    let json = r#"{"open": "{", "call": ".show()"}"#;',
      "    let brace = '{';",
      "    win.show();",
      "    Ok(())",
      "}",
      "#[tauri::command]",
      "pub fn cleanup_pool(pool_name: String) -> Result<(), String> {",
      "    pool.close();",
      "    Ok(())",
      "}",
      "#[tauri::command]",
      "pub fn spawn_popup(app: tauri::AppHandle) -> Result<(), String> {",
      '    let _ = WebviewWindowBuilder::new(&app, "popup", Default::default());',
      "    Ok(())",
      "}",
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
    assert.equal(result.checkedCommands, 5);
    assert.equal(
      result.findings.some((f) => f.message.includes("open_document")),
      false,
    );
    assert.equal(
      result.findings.some((f) => f.message.includes("cleanup_pool")),
      false,
    );
    assert.ok(
      result.findings.some((f) => f.rule === "async-window-mutation" && f.message.includes("spawn_popup")),
    );
    assert.ok(
      result.findings.some((f) => f.rule === "async-window-mutation" && f.message.includes("focus_and_show")),
    );
    assert.ok(
      result.findings.some((f) => f.rule === "thin-tauri-command" && f.message.includes("bloated_handler")),
    );

    const cliCfg = spawnSync(
      process.execPath,
      [commandsScript, "--root", root, "--config", "tauri-guard.json", "--format", "json"],
      { encoding: "utf8" },
    );
    assert.equal(cliCfg.status, 1);
    assert.equal(JSON.parse(cliCfg.stdout).checkedCommands, 5);

    const badFmt = spawnSync(process.execPath, [commandsScript, "--root", root, "--format", "xml"], {
      encoding: "utf8",
    });
    assert.equal(badFmt.status, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
