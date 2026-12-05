import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const WINDOW_MUTATION_CALLS = [".show()", ".hide()", ".set_focus()", ".set_size(", ".set_position("];

function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

function stripCommentsAndStrings(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//gu, " ")
    .replace(/\/\/[^\n]*/gu, " ")
    .replace(/"(?:\\.|[^"\\])*"/gu, '""');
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

function extractCommandBlock(lines, startIndex) {
  let fnLine = startIndex + 1;
  while (fnLine < lines.length && !/\bfn\s+[A-Za-z0-9_]+/u.test(lines[fnLine])) {
    fnLine += 1;
  }
  if (fnLine >= lines.length) return null;

  let brace = 0;
  let started = false;
  let endLine = fnLine;
  const blockLines = [];
  for (let i = fnLine; i < lines.length; i += 1) {
    const line = lines[i];
    blockLines.push(line);
    const cleaned = stripCommentsAndStrings(line);
    for (const ch of cleaned) {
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
  return { fnLine, endLine, text: blockLines.join("\n"), nonBlankLines: blockLines.filter((l) => l.trim()).length };
}

function inspectCommand(rel, block, maxLines, findings) {
  const sigMatch = block.text.match(/\b(async\s+)?fn\s+([A-Za-z0-9_]+)\s*(?:<[^>]*>)?\s*\(([\s\S]*?)\)/u);
  if (!sigMatch) return;
  const isAsync = Boolean(sigMatch[1]);
  const fnName = sigMatch[2];
  const paramsRaw = sigMatch[3];
  const loc = `${rel}:${block.fnLine + 1}`;

  if (block.nonBlankLines > maxLines) {
    findings.push({
      file: loc,
      rule: "thin-tauri-command",
      message: `#[tauri::command] "${fnName}" has ${block.nonBlankLines} non-blank lines (max ${maxLines}); delegate to domain functions`,
    });
  }

  if (fnName.includes("_and_")) {
    findings.push({
      file: loc,
      rule: "no-compound-command-name",
      message: `#[tauri::command] "${fnName}" uses compound "_and_" naming`,
    });
  }

  for (const param of paramsRaw.split(",")) {
    const left = param.split(":")[0]?.trim() ?? "";
    const ident = left.replace(/^mut\s+/u, "").trim();
    if (ident === "id") {
      findings.push({
        file: loc,
        rule: "no-bare-id-param",
        message: `#[tauri::command] "${fnName}" uses bare \`id:\` parameter; name the domain entity explicitly`,
      });
    }
  }

  if (!isAsync) {
    const cleanedBody = stripCommentsAndStrings(block.text);
    const hit = WINDOW_MUTATION_CALLS.find((call) => cleanedBody.includes(call));
    if (hit) {
      findings.push({
        file: loc,
        rule: "async-window-mutation",
        message: `sync #[tauri::command] "${fnName}" calls ${hit}, which can deadlock Windows WebView2; make it async`,
      });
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
    return { checkedCommands: 0, findings: [{ file: srcDirRel, rule: "missing-src-dir", message: `not found: ${srcDirRel}` }] };
  }

  const files = [];
  collectRsFiles(srcDir, files);
  let checkedCommands = 0;

  for (const file of files) {
    const rel = toPosix(root, file);
    const lines = fs.readFileSync(file, "utf8").split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      if (!lines[i].trim().startsWith("#[tauri::command")) continue;
      const block = extractCommandBlock(lines, i);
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
        "src-dir": { type: "string", default: "src-tauri/src" },
        "max-lines": { type: "string", default: "40" },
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
    console.log("Usage: node audit-tauri-commands.mjs [--root <dir>] [--src-dir <dir>] [--max-lines <n>] [--format text|json]");
    process.exit(0);
  }
  const maxLines = Number(values["max-lines"]);
  if (!Number.isInteger(maxLines) || maxLines <= 0) {
    console.error(`Invalid --max-lines: ${values["max-lines"]}`);
    process.exit(2);
  }

  const result = runTauriCommandsAudit({ root: values.root, srcDir: values["src-dir"], maxLines });
  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`Tauri commands audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`Tauri commands audit passed (${result.checkedCommands} command(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
