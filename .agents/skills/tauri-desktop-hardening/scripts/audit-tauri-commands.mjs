import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const UNAMBIGUOUS_WINDOW_CALLS = [
  ".set_focus()",
  ".minimize()",
  ".maximize()",
  ".unminimize()",
  ".unmaximize()",
  ".set_fullscreen(",
  ".set_size(",
  ".set_position(",
  "WebviewWindowBuilder::new(",
  "WebviewWindowBuilder::from_config(",
];
const CONTEXTUAL_WINDOW_CALLS = [".show()", ".hide()", ".close()"];
const WINDOW_CONTEXT_RX =
  /\b(?:WebviewWindow|Window|AppHandle|Manager|get_webview_window|webview_windows|get_window)\b|\b(?:win|window|webview)\s*\.\s*(?:show|hide|close)\s*\(/u;

function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

function tryConsumeRawString(src, i, out) {
  let k = i;
  if (src[k] === "b" || src[k] === "c") k += 1;
  if (src[k] !== "r") return -1;
  k += 1;
  let hashes = 0;
  while (src[k] === "#") {
    hashes += 1;
    k += 1;
  }
  if (src[k] !== '"') return -1;
  for (let p = i; p <= k; p += 1) out.push(" ");
  k += 1;
  const closer = `"${"#".repeat(hashes)}`;
  while (k < src.length) {
    if (src.startsWith(closer, k)) {
      for (let p = 0; p < closer.length; p += 1) out.push(" ");
      return k + closer.length;
    }
    out.push(src[k] === "\n" ? "\n" : " ");
    k += 1;
  }
  return k;
}

function tryConsumeCharLiteral(src, i, out) {
  if (src[i] !== "'") return -1;
  if (src[i + 1] === "\\") {
    let k = i + 2;
    while (k < src.length && src[k] !== "\n" && src[k] !== "'") k += 1;
    if (src[k] === "'") {
      for (let p = i; p <= k; p += 1) out.push(" ");
      return k + 1;
    }
    return -1;
  }
  if (i + 2 < src.length && src[i + 1] !== "\n" && src[i + 1] !== "'" && src[i + 2] === "'") {
    out.push(" ", " ", " ");
    return i + 3;
  }
  return -1;
}

export function maskRustCode(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") {
        out.push(" ");
        i += 1;
      }
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      let depth = 1;
      out.push(" ", " ");
      i += 2;
      while (i < src.length && depth > 0) {
        if (src[i] === "/" && src[i + 1] === "*") {
          depth += 1;
          out.push(" ", " ");
          i += 2;
        } else if (src[i] === "*" && src[i + 1] === "/") {
          depth -= 1;
          out.push(" ", " ");
          i += 2;
        } else {
          out.push(src[i] === "\n" ? "\n" : " ");
          i += 1;
        }
      }
      continue;
    }
    if (ch === "r" || ch === "b" || ch === "c") {
      const prev = i > 0 ? src[i - 1] : " ";
      if (!/[A-Za-z0-9_]/u.test(prev)) {
        const next = tryConsumeRawString(src, i, out);
        if (next !== -1) {
          i = next;
          continue;
        }
      }
    }
    if (ch === '"') {
      out.push(" ");
      i += 1;
      while (i < src.length) {
        if (src[i] === "\\" && i + 1 < src.length) {
          out.push(" ", src[i + 1] === "\n" ? "\n" : " ");
          i += 2;
        } else if (src[i] === '"') {
          out.push(" ");
          i += 1;
          break;
        } else {
          out.push(src[i] === "\n" ? "\n" : " ");
          i += 1;
        }
      }
      continue;
    }
    if (ch === "'") {
      const next = tryConsumeCharLiteral(src, i, out);
      if (next !== -1) {
        i = next;
        continue;
      }
    }
    out.push(ch);
    i += 1;
  }
  return out.join("");
}

function splitTopLevelCommas(text) {
  const parts = [];
  let start = 0;
  let paren = 0;
  let angle = 0;
  let bracket = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "(") paren += 1;
    else if (ch === ")") paren = Math.max(0, paren - 1);
    else if (ch === "<") angle += 1;
    else if (ch === ">") angle = Math.max(0, angle - 1);
    else if (ch === "[") bracket += 1;
    else if (ch === "]") bracket = Math.max(0, bracket - 1);
    else if (ch === "," && paren === 0 && angle === 0 && bracket === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function extractBalancedParen(text, openIdx) {
  let depth = 1;
  let i = openIdx + 1;
  while (i < text.length && depth > 0) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") depth -= 1;
    i += 1;
  }
  return depth === 0 ? text.slice(openIdx + 1, i - 1) : "";
}

function extractCommandBlock(rawLines, maskedLines, attrIndex) {
  let fnLine = attrIndex + 1;
  while (fnLine < maskedLines.length && !/\bfn\s+[A-Za-z0-9_]+/u.test(maskedLines[fnLine])) {
    fnLine += 1;
  }
  if (fnLine >= maskedLines.length) return null;

  let brace = 0;
  let started = false;
  let endLine = fnLine;
  for (let i = fnLine; i < maskedLines.length; i += 1) {
    for (const ch of maskedLines[i]) {
      if (ch === "{") {
        brace += 1;
        started = true;
      } else if (ch === "}") {
        brace -= 1;
      }
    }
    endLine = i;
    if (started && brace === 0) break;
  }
  const rawBlock = rawLines.slice(fnLine, endLine + 1);
  const maskedBlock = maskedLines.slice(fnLine, endLine + 1).join("\n");
  return { fnLine, nonBlankLines: rawBlock.filter((l) => l.trim()).length, maskedBlock };
}

function findSyncWindowMutation(maskedBlock) {
  const unambiguous = UNAMBIGUOUS_WINDOW_CALLS.find((call) => maskedBlock.includes(call));
  if (unambiguous) return unambiguous;
  if (!WINDOW_CONTEXT_RX.test(maskedBlock)) return null;
  return CONTEXTUAL_WINDOW_CALLS.find((call) => maskedBlock.includes(call)) ?? null;
}

function inspectCommand(rel, block, maxLines, findings) {
  const header = block.maskedBlock.match(/\b(async\s+)?fn\s+([A-Za-z0-9_]+)/u);
  if (!header) return;
  const isAsync = Boolean(header[1]);
  const fnName = header[2];
  const openParen = block.maskedBlock.indexOf("(", header.index + header[0].length);
  const paramsRaw = openParen === -1 ? "" : extractBalancedParen(block.maskedBlock, openParen);
  const loc = `${rel}:${block.fnLine + 1}`;

  if (block.nonBlankLines > maxLines) {
    findings.push({
      file: loc,
      severity: "error",
      rule: "thin-tauri-command",
      message: `#[tauri::command] "${fnName}" has ${block.nonBlankLines} non-blank lines (max ${maxLines}); delegate to domain functions`,
    });
  }
  if (fnName.includes("_and_")) {
    findings.push({
      file: loc,
      severity: "warn",
      rule: "no-compound-command-name",
      message: `#[tauri::command] "${fnName}" uses compound "_and_" naming`,
    });
  }
  for (const param of splitTopLevelCommas(paramsRaw)) {
    const left = param.split(":")[0]?.trim() ?? "";
    const ident = left.replace(/^mut\s+/u, "").trim();
    if (ident === "id") {
      findings.push({
        file: loc,
        severity: "warn",
        rule: "no-bare-id-param",
        message: `#[tauri::command] "${fnName}" uses bare \`id:\` parameter; name the domain entity explicitly`,
      });
    }
  }
  if (!isAsync) {
    const hit = findSyncWindowMutation(block.maskedBlock);
    if (hit) {
      findings.push({
        file: loc,
        severity: "error",
        rule: "async-window-mutation",
        message: `sync #[tauri::command] "${fnName}" calls ${hit}, which can deadlock Windows WebView2; make it async`,
      });
    }
  }
}

function collectRsFiles(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || entry.name === "target" || entry.name === "tests") continue;
      collectRsFiles(full, out);
    } else if (entry.name.endsWith(".rs") && !entry.name.endsWith("tests.rs") && !entry.name.endsWith("_tests.rs")) {
      out.push(full);
    }
  }
}

export function runTauriCommandsAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const srcDirRel = options.srcDir ?? "src-tauri/src";
  const srcDir = path.resolve(root, srcDirRel);
  const maxLines = options.maxLines ?? 40;
  const findings = [];

  if (!fs.existsSync(srcDir)) {
    return {
      checkedCommands: 0,
      findings: [{ file: srcDirRel, severity: "error", rule: "missing-src-dir", message: `not found: ${srcDirRel}` }],
    };
  }

  const files = [];
  collectRsFiles(srcDir, files);
  let checkedCommands = 0;

  for (const file of files) {
    const rel = toPosix(root, file);
    const raw = fs.readFileSync(file, "utf8");
    const masked = maskRustCode(raw);
    const rawLines = raw.split("\n");
    const maskedLines = masked.split("\n");
    for (let i = 0; i < maskedLines.length; i += 1) {
      if (!maskedLines[i].trim().startsWith("#[tauri::command")) continue;
      const block = extractCommandBlock(rawLines, maskedLines, i);
      if (!block) continue;
      checkedCommands += 1;
      inspectCommand(rel, block, maxLines, findings);
    }
  }

  return { checkedCommands, findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        "src-dir": { type: "string" },
        "max-lines": { type: "string" },
        config: { type: "string" },
        strict: { type: "boolean", default: false },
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
    console.log(
      "Usage: node audit-tauri-commands.mjs [--root <dir>] [--src-dir <dir>] [--max-lines <n>] [--config <file>] [--strict] [--format text|json]",
    );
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
      fileConfig = parsed.tauriCommands ?? parsed;
    } catch (error) {
      console.error(`Failed to load config: ${error.message}`);
      process.exit(2);
    }
  }

  const maxLinesRaw = values["max-lines"] ?? fileConfig.maxLines ?? 40;
  const maxLines = Number(maxLinesRaw);
  if (!Number.isInteger(maxLines) || maxLines <= 0) {
    console.error(`Invalid --max-lines: ${maxLinesRaw}`);
    process.exit(2);
  }

  const result = runTauriCommandsAudit({
    ...fileConfig,
    root: values.root,
    srcDir: values["src-dir"] ?? fileConfig.srcDir ?? "src-tauri/src",
    maxLines,
  });
  const strict = values.strict || Boolean(fileConfig.strict);
  const failing = result.findings.filter((f) => strict || f.severity === "error");

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    const label = failing.length > 0 ? "failed" : "passed with warnings";
    console.error(`Tauri commands audit ${label} (${result.findings.length} finding(s)):`);
    for (const item of result.findings) {
      console.error(`  - [${item.severity}:${item.rule}] ${item.file}: ${item.message}`);
    }
  } else {
    console.log(`Tauri commands audit passed (${result.checkedCommands} command(s)).`);
  }
  process.exit(failing.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
