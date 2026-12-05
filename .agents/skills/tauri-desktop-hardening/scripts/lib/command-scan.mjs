import { extractBalancedParen, splitTopLevelCommas } from "./rust-scan.mjs";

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

export function extractCommandBlock(rawLines, maskedLines, attrIndex) {
  let fnLine = attrIndex + 1;
  while (fnLine < maskedLines.length && !/\bfn\s+[A-Za-z0-9_]+/u.test(maskedLines[fnLine])) {
    fnLine += 1;
  }
  if (fnLine >= maskedLines.length) return null;
  return { fnLine, ...locateFunctionBodyEnd(rawLines, maskedLines, fnLine) };
}

function locateFunctionBodyEnd(rawLines, maskedLines, fnLine) {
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
  return {
    nonBlankLines: rawLines.slice(fnLine, endLine + 1).filter((line) => line.trim()).length,
    maskedBlock: maskedLines.slice(fnLine, endLine + 1).join("\n"),
  };
}

function findSyncWindowMutation(maskedBlock) {
  const unambiguous = UNAMBIGUOUS_WINDOW_CALLS.find((call) => maskedBlock.includes(call));
  if (unambiguous) return unambiguous;
  if (!WINDOW_CONTEXT_RX.test(maskedBlock)) return null;
  return CONTEXTUAL_WINDOW_CALLS.find((call) => maskedBlock.includes(call)) ?? null;
}

function checkCommandLength(ctx, block) {
  if (block.nonBlankLines <= ctx.maxLines) return;
  ctx.findings.push({
    file: ctx.loc,
    severity: "error",
    rule: "thin-tauri-command",
    message: `#[tauri::command] "${ctx.fnName}" has ${block.nonBlankLines} non-blank lines (max ${ctx.maxLines}); delegate to domain functions`,
  });
}

function checkCommandParams(ctx, paramsRaw) {
  for (const param of splitTopLevelCommas(paramsRaw)) {
    const left = param.split(":")[0]?.trim() ?? "";
    const ident = left.replace(/^mut\s+/u, "").trim();
    if (ident !== "id") continue;
    ctx.findings.push({
      file: ctx.loc,
      severity: "warn",
      rule: "no-bare-id-param",
      message: `#[tauri::command] "${ctx.fnName}" uses bare \`id:\` parameter; name the domain entity explicitly`,
    });
  }
}

export function inspectCommand(rel, block, maxLines, findings) {
  const header = block.maskedBlock.match(/\b(async\s+)?fn\s+([A-Za-z0-9_]+)/u);
  if (!header) return;
  const ctx = {
    fnName: header[2],
    isAsync: Boolean(header[1]),
    loc: `${rel}:${block.fnLine + 1}`,
    maxLines,
    findings,
  };
  const openParen = block.maskedBlock.indexOf("(", header.index + header[0].length);
  const paramsRaw = openParen === -1 ? "" : extractBalancedParen(block.maskedBlock, openParen);

  checkCommandLength(ctx, block);
  if (ctx.fnName.includes("_and_")) {
    ctx.findings.push({
      file: ctx.loc,
      severity: "warn",
      rule: "no-compound-command-name",
      message: `#[tauri::command] "${ctx.fnName}" uses compound "_and_" naming`,
    });
  }
  checkCommandParams(ctx, paramsRaw);
  if (ctx.isAsync) return;
  const hit = findSyncWindowMutation(block.maskedBlock);
  if (!hit) return;
  ctx.findings.push({
    file: ctx.loc,
    severity: "error",
    rule: "async-window-mutation",
    message: `sync #[tauri::command] "${ctx.fnName}" calls ${hit}, which can deadlock Windows WebView2; make it async`,
  });
}
