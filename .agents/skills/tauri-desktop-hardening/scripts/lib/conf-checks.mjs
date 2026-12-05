import fs from "node:fs";
import path from "node:path";

const DEFAULT_FORBIDDEN_PATTERNS = ["^shell:default$", "^shell:allow-execute$", "^sql:", "^fs:default$"];
const DEFAULT_ALLOWED_CONNECT = ["http://ipc.localhost", "http://asset.localhost", "ipc:"];

function addFinding(findings, file, rule, message) {
  findings.push({ file, rule, message });
}

function advanceTomlQuoteState(ch, state) {
  if (ch === '"' && !state.inSingle) state.inDouble = !state.inDouble;
  else if (ch === "'" && !state.inDouble) state.inSingle = !state.inSingle;
}

function findTomlCommentStart(line) {
  const state = { inDouble: false, inSingle: false };
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "\\" && state.inDouble) {
      i += 1;
      continue;
    }
    if (ch === "#") {
      if (!state.inDouble && !state.inSingle) return i;
      continue;
    }
    advanceTomlQuoteState(ch, state);
  }
  return -1;
}

function stripTomlComments(raw) {
  return raw
    .split("\n")
    .map((line) => {
      const commentIdx = findTomlCommentStart(line);
      return commentIdx === -1 ? line : line.slice(0, commentIdx);
    })
    .join("\n");
}

function compilePermissionRegexes(options) {
  const base = options.forbiddenPermissionPatterns ?? DEFAULT_FORBIDDEN_PATTERNS;
  const extra = options.extraForbiddenPermissionPatterns ?? [];
  return [...base, ...extra].map((pattern) => new RegExp(pattern, "u"));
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

function checkConnectSrcExternal(ctx, connectUrls) {
  const allowedOrigins = new Set(ctx.options.allowedConnectOrigins ?? DEFAULT_ALLOWED_CONNECT);
  const externalOrigins = connectUrls.filter((entry) => !allowedOrigins.has(entry));
  if (externalOrigins.length === 0) return;
  addFinding(
    ctx.findings,
    ctx.confRel,
    "csp-external-connect-src",
    `CSP connect-src opens unapproved external origin(s): ${externalOrigins.join(", ")}`,
  );
}

function checkCsp(ctx, conf) {
  const csp = conf.app?.security?.csp;
  if (!ctx.options.allowDisabledCsp && isCspDisabled(csp)) {
    addFinding(
      ctx.findings,
      ctx.confRel,
      "csp-disabled",
      "app.security.csp is null, missing, or empty; declare an explicit Content-Security-Policy",
    );
    return;
  }
  if (csp === null || csp === undefined) return;
  const connectSrc = extractConnectSrcText(csp);
  const connectUrls = connectSrc.match(/\bhttps?:\/\/[^\s;]+|\bhttps:/gu) ?? [];
  checkConnectSrcExternal(ctx, connectUrls);
}

function checkWebviewGrants(ctx, cap, capRel) {
  for (const target of [...(cap.windows ?? []), ...(cap.webviews ?? [])]) {
    if (!ctx.untrustedWebviews.has(target)) continue;
    addFinding(
      ctx.findings,
      capRel,
      "untrusted-webview-grant",
      `capability must never grant permissions to "${target}"`,
    );
  }
}

function checkCapabilityPermissions(ctx, cap, capRel) {
  for (const perm of cap.permissions ?? []) {
    const id = typeof perm === "string" ? perm : (perm?.identifier ?? "");
    if (!id || !ctx.forbiddenRegexes.some((rx) => rx.test(id))) continue;
    addFinding(
      ctx.findings,
      capRel,
      "forbidden-capability-permission",
      `grants forbidden permission "${id}"`,
    );
  }
}

function checkCapabilityEntry(ctx, name) {
  const capRel = `${ctx.tauriDirRel}/capabilities/${name}`;
  const raw = fs.readFileSync(path.join(ctx.capDir, name), "utf8");
  const cap = JSON.parse(raw);
  if (cap.identifier) ctx.fileIdentifiers.push(cap.identifier);
  if (!ctx.options.allowRemoteCapabilities && Object.hasOwn(cap, "remote")) {
    addFinding(ctx.findings, capRel, "no-remote-capability", "capability must not declare `remote` access");
  }
  if (raw.includes("$HOME")) {
    addFinding(ctx.findings, capRel, "no-home-fs-scope", "capability must not grant $HOME filesystem scope");
  }
  checkWebviewGrants(ctx, cap, capRel);
  checkCapabilityPermissions(ctx, cap, capRel);
}

function checkCapabilityDir(ctx) {
  const capDir = path.join(ctx.tauriDir, "capabilities");
  if (!fs.existsSync(capDir)) return;
  const scan = {
    ...ctx,
    capDir,
    forbiddenRegexes: compilePermissionRegexes(ctx.options),
    untrustedWebviews: new Set(ctx.options.untrustedWebviews ?? []),
  };
  const names = fs
    .readdirSync(capDir)
    .filter((entry) => entry.endsWith(".json"))
    .toSorted();
  for (const name of names) checkCapabilityEntry(scan, name);
}

// Only enforce explicit sync when app.security.capabilities is declared; omitting it lets Tauri 2 auto-load all files.
function checkCapabilitySync(ctx, conf) {
  const declaredCaps = conf.app?.security?.capabilities;
  if (!Array.isArray(declaredCaps)) return;
  const enabled = declaredCaps.filter((item) => typeof item === "string").toSorted();
  const discovered = ctx.fileIdentifiers.toSorted();
  if (JSON.stringify(enabled) === JSON.stringify(discovered)) return;
  addFinding(
    ctx.findings,
    ctx.confRel,
    "capability-list-sync",
    `capabilities/*.json [${discovered.join(", ")}] out of sync with tauri.conf.json [${enabled.join(", ")}]`,
  );
}

export function checkTauriConfAndCapabilities(tauriDir, tauriDirRel, options, findings) {
  const confRel = `${tauriDirRel}/tauri.conf.json`;
  const confPath = path.join(tauriDir, "tauri.conf.json");
  if (!fs.existsSync(confPath)) {
    addFinding(findings, confRel, "missing-tauri-conf", `tauri.conf.json not found at ${confRel}`);
    return;
  }
  const ctx = { tauriDir, tauriDirRel, confRel, options, findings, fileIdentifiers: [] };
  const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
  checkCsp(ctx, conf);
  checkCapabilityDir(ctx);
  checkCapabilitySync(ctx, conf);
}

function checkCargoDependencyLines(ctx, manifest) {
  for (const line of manifest.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      checkCargoSection(ctx, trimmed);
      continue;
    }
    checkCargoDepEntry(ctx, trimmed);
  }
}

function checkCargoSection(ctx, trimmed) {
  ctx.inUnconditionalDeps = trimmed === "[dependencies]" || trimmed === "[workspace.dependencies]";
  const subtableMatch = trimmed.match(/^\[(?:workspace\.)?dependencies\.([A-Za-z0-9_-]+)\]$/u);
  if (!subtableMatch || !isOsSpecificCrate(subtableMatch[1])) return;
  addFinding(
    ctx.findings,
    ctx.cargoRel,
    "os-crate-target-gate",
    `OS-specific crate "${subtableMatch[1]}" must be target-gated, not in unconditional ${trimmed}`,
  );
}

function checkCargoDepEntry(ctx, trimmed) {
  if (!ctx.inUnconditionalDeps || !trimmed) return;
  const crateName = trimmed.split("=")[0].trim();
  if (!isOsSpecificCrate(crateName)) return;
  addFinding(
    ctx.findings,
    ctx.cargoRel,
    "os-crate-target-gate",
    `OS-specific crate "${crateName}" must be target-gated, not in unconditional [dependencies]`,
  );
}

export function checkCargoToml(tauriDir, tauriDirRel, options, findings) {
  const cargoRel = `${tauriDirRel}/Cargo.toml`;
  const cargoPath = path.join(tauriDir, "Cargo.toml");
  if (!fs.existsSync(cargoPath)) return;
  const manifest = stripTomlComments(fs.readFileSync(cargoPath, "utf8"));
  if (!options.allowWebviewSql && /\btauri-plugin-sql\b/u.test(manifest)) {
    addFinding(
      findings,
      cargoRel,
      "no-webview-sql-plugin",
      "tauri-plugin-sql is forbidden; keep SQL authority in Rust",
    );
  }
  checkCargoDependencyLines({ cargoRel, findings, inUnconditionalDeps: false }, manifest);
  if (options.forbidLegacyPermissionsDir && fs.existsSync(path.join(tauriDir, "permissions"))) {
    addFinding(
      findings,
      `${tauriDirRel}/permissions`,
      "no-legacy-permissions-dir",
      "legacy permissions/ directory exists; let in-process plugins generate their own ACLs",
    );
  }
}
