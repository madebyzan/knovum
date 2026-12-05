import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_FORBIDDEN_PATTERNS = ["^shell:default$", "^shell:allow-execute$", "^sql:", "^fs:default$"];
const DEFAULT_ALLOWED_CONNECT = ["http://ipc.localhost", "http://asset.localhost", "ipc:"];

function addFinding(findings, file, rule, message) {
  findings.push({ file, rule, message });
}

function stripTomlComments(raw) {
  return raw
    .split("\n")
    .map((line) => {
      let inDouble = false;
      let inSingle = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === "\\" && inDouble) {
          i += 1;
          continue;
        }
        if (ch === '"' && !inSingle) inDouble = !inDouble;
        else if (ch === "'" && !inDouble) inSingle = !inSingle;
        else if (ch === "#" && !inDouble && !inSingle) return line.slice(0, i);
      }
      return line;
    })
    .join("\n");
}

function compilePermissionRegexes(options) {
  const base = options.forbiddenPermissionPatterns ?? DEFAULT_FORBIDDEN_PATTERNS;
  const extra = options.extraForbiddenPermissionPatterns ?? [];
  const all = [...base, ...extra];
  return all.map((pattern) => new RegExp(pattern, "u"));
}

function extractConnectSrcText(csp) {
  if (typeof csp === "string") {
    return csp.match(/connect-src[^;]*/u)?.[0] ?? "";
  }
  if (csp && typeof csp === "object" && !Array.isArray(csp)) {
    const val = csp["connect-src"];
    if (Array.isArray(val)) return val.join(" ");
    if (typeof val === "string") return val;
  }
  return "";
}

function isCspDisabled(csp) {
  if (csp === null || csp === undefined) return true;
  if (typeof csp === "string") return csp.trim().length === 0;
  if (typeof csp === "object" && !Array.isArray(csp)) return Object.keys(csp).length === 0;
  return false;
}

function isOsSpecificCrate(crateName) {
  return (
    crateName.startsWith("objc2") ||
    crateName === "windows" ||
    crateName === "windows-sys" ||
    crateName === "core-graphics"
  );
}

function checkTauriConfAndCapabilities(tauriDir, tauriDirRel, options, findings) {
  const confRel = `${tauriDirRel}/tauri.conf.json`;
  const confPath = path.join(tauriDir, "tauri.conf.json");
  if (!fs.existsSync(confPath)) {
    addFinding(findings, confRel, "missing-tauri-conf", `tauri.conf.json not found at ${confRel}`);
    return;
  }

  const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
  const csp = conf.app?.security?.csp;
  if (!options.allowDisabledCsp && isCspDisabled(csp)) {
    addFinding(
      findings,
      confRel,
      "csp-disabled",
      "app.security.csp is null, missing, or empty; declare an explicit Content-Security-Policy",
    );
  } else if (csp !== null && csp !== undefined) {
    const connectSrc = extractConnectSrcText(csp);
    const connectUrls = connectSrc.match(/\bhttps?:\/\/[^\s;]+|\bhttps:/gu) ?? [];
    const allowedOrigins = new Set(options.allowedConnectOrigins ?? DEFAULT_ALLOWED_CONNECT);
    const externalOrigins = connectUrls.filter((entry) => !allowedOrigins.has(entry));
    if (externalOrigins.length > 0) {
      addFinding(
        findings,
        confRel,
        "csp-external-connect-src",
        `CSP connect-src opens unapproved external origin(s): ${externalOrigins.join(", ")}`,
      );
    }
  }

  const capDir = path.join(tauriDir, "capabilities");
  if (!fs.existsSync(capDir)) return;
  const forbiddenRegexes = compilePermissionRegexes(options);
  const untrustedWebviews = new Set(options.untrustedWebviews ?? []);
  const fileIdentifiers = [];

  for (const name of fs.readdirSync(capDir).filter((entry) => entry.endsWith(".json")).sort()) {
    const capRel = `${tauriDirRel}/capabilities/${name}`;
    const raw = fs.readFileSync(path.join(capDir, name), "utf8");
    const cap = JSON.parse(raw);
    if (cap.identifier) fileIdentifiers.push(cap.identifier);

    if (!options.allowRemoteCapabilities && Object.hasOwn(cap, "remote")) {
      addFinding(findings, capRel, "no-remote-capability", "capability must not declare `remote` access");
    }
    if (raw.includes("$HOME")) {
      addFinding(findings, capRel, "no-home-fs-scope", "capability must not grant $HOME filesystem scope");
    }
    for (const target of [...(cap.windows ?? []), ...(cap.webviews ?? [])]) {
      if (untrustedWebviews.has(target)) {
        addFinding(findings, capRel, "untrusted-webview-grant", `capability must never grant permissions to "${target}"`);
      }
    }
    for (const perm of cap.permissions ?? []) {
      const id = typeof perm === "string" ? perm : perm?.identifier ?? "";
      if (id && forbiddenRegexes.some((rx) => rx.test(id))) {
        addFinding(findings, capRel, "forbidden-capability-permission", `grants forbidden permission "${id}"`);
      }
    }
  }

  // Only enforce explicit sync when app.security.capabilities is declared; omitting it lets Tauri 2 auto-load all files.
  const declaredCaps = conf.app?.security?.capabilities;
  if (Array.isArray(declaredCaps)) {
    const enabled = declaredCaps.filter((item) => typeof item === "string").sort();
    const discovered = fileIdentifiers.sort();
    if (JSON.stringify(enabled) !== JSON.stringify(discovered)) {
      addFinding(
        findings,
        confRel,
        "capability-list-sync",
        `capabilities/*.json [${discovered.join(", ")}] out of sync with tauri.conf.json [${enabled.join(", ")}]`,
      );
    }
  }
}

function checkCargoToml(tauriDir, tauriDirRel, options, findings) {
  const cargoRel = `${tauriDirRel}/Cargo.toml`;
  const cargoPath = path.join(tauriDir, "Cargo.toml");
  if (!fs.existsSync(cargoPath)) return;
  const manifest = stripTomlComments(fs.readFileSync(cargoPath, "utf8"));

  if (!options.allowWebviewSql && /\btauri-plugin-sql\b/u.test(manifest)) {
    addFinding(findings, cargoRel, "no-webview-sql-plugin", "tauri-plugin-sql is forbidden; keep SQL authority in Rust");
  }

  let inUnconditionalDeps = false;
  for (const line of manifest.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      inUnconditionalDeps = trimmed === "[dependencies]" || trimmed === "[workspace.dependencies]";
      const subtableMatch = trimmed.match(/^\[(?:workspace\.)?dependencies\.([A-Za-z0-9_-]+)\]$/u);
      if (subtableMatch && isOsSpecificCrate(subtableMatch[1])) {
        addFinding(
          findings,
          cargoRel,
          "os-crate-target-gate",
          `OS-specific crate "${subtableMatch[1]}" must be target-gated, not in unconditional ${trimmed}`,
        );
      }
      continue;
    }
    if (!inUnconditionalDeps || !trimmed) continue;
    const crateName = trimmed.split("=")[0].trim();
    if (isOsSpecificCrate(crateName)) {
      addFinding(
        findings,
        cargoRel,
        "os-crate-target-gate",
        `OS-specific crate "${crateName}" must be target-gated, not in unconditional [dependencies]`,
      );
    }
  }

  if (options.forbidLegacyPermissionsDir && fs.existsSync(path.join(tauriDir, "permissions"))) {
    addFinding(
      findings,
      `${tauriDirRel}/permissions`,
      "no-legacy-permissions-dir",
      "legacy permissions/ directory exists; let in-process plugins generate their own ACLs",
    );
  }
}

export function runTauriSecurityAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const tauriDirRel = options.tauriDir ?? "src-tauri";
  const tauriDir = path.resolve(root, tauriDirRel);
  const findings = [];

  if (!fs.existsSync(tauriDir)) {
    addFinding(findings, tauriDirRel, "missing-tauri-dir", `Tauri directory not found: ${tauriDirRel}`);
    return { findings };
  }

  checkTauriConfAndCapabilities(tauriDir, tauriDirRel, options, findings);
  checkCargoToml(tauriDir, tauriDirRel, options, findings);
  return { findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        "tauri-dir": { type: "string" },
        config: { type: "string" },
        format: { type: "string", default: "text" },
        help: { type: "boolean", default: false },
      },
      strict: true,
    }));
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
  if (values.help) {
    console.log("Usage: node audit-tauri-security.mjs [--root <dir>] [--tauri-dir <dir>] [--config <file>] [--format text|json]");
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }

  let fileConfig = {};
  if (values.config) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.resolve(values.root, values.config), "utf8"));
      fileConfig = parsed.tauriSecurity ?? parsed;
    } catch (error) {
      console.error(`Failed to load config: ${error.message}`);
      process.exit(2);
    }
  }

  let result;
  try {
    result = runTauriSecurityAudit({
      ...fileConfig,
      root: values.root,
      tauriDir: values["tauri-dir"] ?? fileConfig.tauriDir ?? "src-tauri",
    });
  } catch (error) {
    console.error(`Audit failed: ${error.message}`);
    process.exit(2);
  }

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`Tauri security audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log("Tauri security audit passed.");
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
