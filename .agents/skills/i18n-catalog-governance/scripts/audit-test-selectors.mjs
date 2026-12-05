import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_TEST_SUFFIXES = [".test.ts", ".test.tsx", ".spec.ts", ".spec.tsx"];
const DEFAULT_IGNORE_DIRS = new Set([".git", "node_modules", "dist", "build", "target", "generated"]);
const LOOKUP_CALL = /\.(?:find|filter|findIndex|findLast)\s*\(/gu;
const RENDERED_TEXT = /\.(?:text|html)\s*\(\s*\)|\.(?:textContent|innerText|innerHTML)\b/u;
const E2E_TEXT_SELECTOR =
  /(?:^text=|:has-text\(|\/\/[^\n]*\[[^\]]*(?:\btext\s*\(\s*\)|\bnormalize-space\s*\())/u;
const TESTING_LIBRARY_TEXT_QUERY = /\b(?:get|find|query)(?:All)?ByText\s*\(/gu;
const IGNORE_DIRECTIVE = /\bselector-guard-ignore\b(?:\s*:\s*(.*))?/u;
const REGEX_PREV_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "in",
  "of",
  "typeof",
  "void",
  "delete",
  "await",
  "yield",
  "else",
  "do",
]);
const REGEX_PREV_PUNCT = new Set(["", "(", "[", "{", ",", ";", ":", "=", "!", "&", "|", "?", "+", "-", "*", "%", "^", "~", "<", ">"]);

function toPosix(root, absPath) {
  return path.relative(root, absPath).split(path.sep).join("/");
}

function buildLineStarts(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === "\n") starts.push(i + 1);
  }
  return starts;
}

function offsetToLine(lineStarts, offset) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return hi + 1;
}

export function scanJsLexical(source) {
  const out = [];
  const comments = [];
  const strings = [];
  const len = source.length;
  let i = 0;
  let line = 1;

  function canStartRegex(lastSig, lastWord) {
    if (lastWord) return REGEX_PREV_KEYWORDS.has(lastWord);
    return REGEX_PREV_PUNCT.has(lastSig);
  }

  function scanCode(stopOnCloseBrace) {
    let braceDepth = 0;
    let lastSig = "";
    let lastWord = "";

    while (i < len) {
      const ch = source[i];
      if (ch === "\n") {
        out.push("\n");
        line += 1;
        i += 1;
        continue;
      }
      if (stopOnCloseBrace && ch === "}" && braceDepth === 0) return;

      if (ch === "/" && source[i + 1] === "/") {
        const start = i + 2;
        out.push(" ", " ");
        i += 2;
        while (i < len && source[i] !== "\n") {
          out.push(" ");
          i += 1;
        }
        comments.push({ line, endLine: line, text: source.slice(start, i) });
        continue;
      }

      if (ch === "/" && source[i + 1] === "*") {
        const startLine = line;
        const start = i + 2;
        out.push(" ", " ");
        i += 2;
        while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
          if (source[i] === "\n") {
            out.push("\n");
            line += 1;
          } else {
            out.push(" ");
          }
          i += 1;
        }
        const text = source.slice(start, i);
        if (i < len) {
          out.push(" ", " ");
          i += 2;
        }
        comments.push({ line: startLine, endLine: line, text });
        continue;
      }

      if (ch === "'" || ch === '"') {
        const quote = ch;
        const startLine = line;
        const start = i;
        let value = "";
        out.push(quote);
        i += 1;
        while (i < len) {
          const cur = source[i];
          if (cur === "\\" && i + 1 < len) {
            const next = source[i + 1];
            value += cur + next;
            if (next === "\n") {
              out.push(" ", "\n");
              line += 1;
            } else {
              out.push(" ", " ");
            }
            i += 2;
            continue;
          }
          if (cur === quote) {
            out.push(quote);
            i += 1;
            break;
          }
          if (cur === "\n") {
            out.push("\n");
            line += 1;
          } else {
            out.push(" ");
          }
          value += cur;
          i += 1;
        }
        strings.push({ line: startLine, start, end: i, value });
        lastSig = quote;
        lastWord = "";
        continue;
      }

      if (ch === "`") {
        const startLine = line;
        const start = i;
        let value = "";
        let hasExpr = false;
        out.push("`");
        i += 1;
        while (i < len) {
          const cur = source[i];
          if (cur === "\\" && i + 1 < len) {
            const next = source[i + 1];
            value += cur + next;
            if (next === "\n") {
              out.push(" ", "\n");
              line += 1;
            } else {
              out.push(" ", " ");
            }
            i += 2;
            continue;
          }
          if (cur === "$" && source[i + 1] === "{") {
            hasExpr = true;
            out.push("$", "{");
            i += 2;
            scanCode(true);
            if (i < len && source[i] === "}") {
              out.push("}");
              i += 1;
            }
            continue;
          }
          if (cur === "`") {
            out.push("`");
            i += 1;
            break;
          }
          if (cur === "\n") {
            out.push("\n");
            line += 1;
          } else {
            out.push(" ");
          }
          value += cur;
          i += 1;
        }
        strings.push({ line: startLine, start, end: i, value, hasExpr });
        lastSig = "`";
        lastWord = "";
        continue;
      }

      if (ch === "/" && canStartRegex(lastSig, lastWord)) {
        out.push("/");
        i += 1;
        let inClass = false;
        while (i < len && source[i] !== "\n") {
          const cur = source[i];
          if (cur === "\\" && i + 1 < len && source[i + 1] !== "\n") {
            out.push(" ", " ");
            i += 2;
            continue;
          }
          if (cur === "[") inClass = true;
          else if (cur === "]") inClass = false;
          else if (cur === "/" && !inClass) {
            out.push("/");
            i += 1;
            break;
          }
          out.push(" ");
          i += 1;
        }
        lastSig = "/";
        lastWord = "";
        continue;
      }

      if (/[A-Za-z0-9_$]/u.test(ch)) {
        const start = i;
        while (i < len && /[A-Za-z0-9_$]/u.test(source[i])) {
          out.push(source[i]);
          i += 1;
        }
        lastWord = source.slice(start, i);
        lastSig = lastWord[lastWord.length - 1];
        continue;
      }

      if (/\s/u.test(ch)) {
        out.push(ch);
        i += 1;
        continue;
      }

      if (ch === "{") braceDepth += 1;
      else if (ch === "}" && braceDepth > 0) braceDepth -= 1;
      out.push(ch);
      lastSig = ch;
      lastWord = "";
      i += 1;
    }
  }

  scanCode(false);
  return { masked: out.join(""), comments, strings };
}

function findMatchingCloseParen(masked, openIndex) {
  let depth = 1;
  let idx = openIndex + 1;
  while (idx < masked.length && depth > 0) {
    if (masked[idx] === "(") depth += 1;
    else if (masked[idx] === ")") depth -= 1;
    idx += 1;
  }
  return depth === 0 ? idx - 1 : masked.length;
}

function detectFileOccurrences(source, options) {
  const lineStarts = buildLineStarts(source);
  const { masked, comments, strings } = scanJsLexical(source);
  const rawHits = [];

  const candidates = [];
  for (const match of masked.matchAll(LOOKUP_CALL)) {
    const openParen = match.index + match[0].length - 1;
    const closeParen = findMatchingCloseParen(masked, openParen);
    candidates.push({
      start: match.index,
      openParen,
      closeParen,
      line: offsetToLine(lineStarts, match.index),
      method: match[0].slice(1, -1).trim(),
    });
  }

  // Evaluate innermost locator calls first so nested .filter(... .filter(x => x.text())) is not double-counted.
  candidates.sort((a, b) => a.closeParen - a.openParen - (b.closeParen - b.openParen));
  const matchedInnerRanges = [];
  for (const cand of candidates) {
    let slice = masked.slice(cand.openParen + 1, cand.closeParen);
    for (const [innerStart, innerEnd] of matchedInnerRanges) {
      if (innerStart > cand.openParen && innerEnd < cand.closeParen) {
        const relStart = innerStart - (cand.openParen + 1);
        const relEnd = innerEnd - (cand.openParen + 1);
        slice = slice.slice(0, relStart) + " ".repeat(relEnd - relStart) + slice.slice(relEnd);
      }
    }
    if (RENDERED_TEXT.test(slice)) {
      matchedInnerRanges.push([cand.openParen, cand.closeParen]);
      rawHits.push({
        line: cand.line,
        rule: "text-based-selector",
        message: `locates element via rendered text inside .${cand.method}(...); use data-testid, ARIA, or structural attributes`,
      });
    }
  }

  if (options.checkE2eTextSelectors !== false) {
    for (const str of strings) {
      if (E2E_TEXT_SELECTOR.test(str.value)) {
        rawHits.push({
          line: str.line,
          rule: "e2e-text-selector",
          message: `uses rendered-text selector "${str.value.slice(0, 60)}"; use data-testid, ARIA, or structural attributes`,
        });
      }
    }
  }

  if (options.forbidGetByText) {
    for (const match of masked.matchAll(TESTING_LIBRARY_TEXT_QUERY)) {
      rawHits.push({
        line: offsetToLine(lineStarts, match.index),
        rule: "no-get-by-text",
        message: `uses ${match[0].slice(0, -1)}(); prefer getByRole or getByTestId`,
      });
    }
  }

  rawHits.sort((a, b) => a.line - b.line);

  const directiveFindings = [];
  const activeDirectives = [];
  for (const comment of comments) {
    const match = comment.text.match(IGNORE_DIRECTIVE);
    if (!match) continue;
    const reason = (match[1] ?? "").trim();
    if (!reason) {
      directiveFindings.push({
        line: comment.line,
        rule: "missing-ignore-reason",
        message: "selector-guard-ignore directive must include a reason (`// selector-guard-ignore: <reason>`)",
      });
      continue;
    }
    activeDirectives.push({ line: comment.endLine, used: false });
  }

  const unsuppressed = [];
  for (const hit of rawHits) {
    const suppressor = activeDirectives.find((d) => d.line === hit.line || d.line === hit.line - 1);
    if (suppressor) {
      suppressor.used = true;
    } else {
      unsuppressed.push(hit);
    }
  }

  if (options.reportUnusedIgnores !== false) {
    for (const directive of activeDirectives) {
      if (!directive.used) {
        directiveFindings.push({
          line: directive.line,
          rule: "unused-ignore-directive",
          message: "unused selector-guard-ignore directive; remove it",
        });
      }
    }
  }

  return { unsuppressed, directiveFindings };
}

function collectTestFiles(root, dirs, suffixes, out) {
  for (const relDir of dirs) {
    const absDir = path.resolve(root, relDir);
    if (!fs.existsSync(absDir)) continue;
    function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!DEFAULT_IGNORE_DIRS.has(entry.name) && !entry.name.startsWith(".")) walk(full);
        } else if (suffixes.some((suffix) => entry.name.endsWith(suffix))) {
          out.push(full);
        }
      }
    }
    walk(absDir);
  }
}

export function runTestSelectorAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const dirs = options.dirs?.length ? options.dirs : ["src", "tests"].filter((d) => fs.existsSync(path.join(root, d)));
  const suffixes = options.testSuffixes?.length ? options.testSuffixes : DEFAULT_TEST_SUFFIXES;
  const baselineFiles = options.baseline?.files ?? {};
  const hasBaseline = Boolean(options.baseline);
  const files = [];
  collectTestFiles(root, dirs, suffixes, files);
  files.sort();

  const findings = [];
  const countsByFile = {};

  for (const absPath of files) {
    const rel = toPosix(root, absPath);
    const source = fs.readFileSync(absPath, "utf8");
    const { unsuppressed, directiveFindings } = detectFileOccurrences(source, options);

    for (const item of directiveFindings) {
      findings.push({ file: `${rel}:${item.line}`, rule: item.rule, message: item.message });
    }

    const count = unsuppressed.length;
    if (count > 0) countsByFile[rel] = count;

    const allowed = hasBaseline ? (baselineFiles[rel] ?? 0) : 0;
    if (count > allowed) {
      for (const hit of unsuppressed) {
        findings.push({
          file: `${rel}:${hit.line}`,
          rule: hit.rule,
          message: hasBaseline ? `${hit.message} (file count ${count} > baseline ${allowed})` : hit.message,
        });
      }
    } else if (hasBaseline && allowed > 0 && count < allowed) {
      findings.push({
        file: rel,
        rule: "stale-baseline",
        message: `baseline allows ${allowed} occurrence(s) but only ${count} remain; tighten baseline with --update-baseline`,
      });
    }
  }

  if (hasBaseline) {
    const scannedSet = new Set(files.map((f) => toPosix(root, f)));
    for (const [rel, allowed] of Object.entries(baselineFiles)) {
      if (allowed <= 0 || !scannedSet.has(rel)) {
        findings.push({
          file: rel,
          rule: "stale-baseline",
          message: `baseline entry for "${rel}" (${allowed}) is obsolete (file missing or 0 occurrences); remove it`,
        });
      }
    }
  }

  return { checkedFiles: files.length, countsByFile, findings };
}

function writeBaseline(baselinePath, existingBaseline, countsByFile, allowIncrease) {
  const prevFiles = existingBaseline?.files ?? {};
  const increased = [];
  if (existingBaseline && !allowIncrease) {
    for (const [rel, count] of Object.entries(countsByFile)) {
      const prev = prevFiles[rel] ?? 0;
      if (count > prev) increased.push(`${rel} (${prev} -> ${count})`);
    }
  }
  if (increased.length > 0) {
    return {
      ok: false,
      error: `Refusing to increase baseline without --allow-increase: ${increased.join(", ")}`,
    };
  }
  const sortedFiles = Object.fromEntries(
    Object.entries(countsByFile)
      .filter(([, count]) => count > 0)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
  fs.writeFileSync(baselinePath, `${JSON.stringify({ version: 1, files: sortedFiles }, null, 2)}\n`, "utf8");
  return { ok: true, count: Object.keys(sortedFiles).length };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        dirs: { type: "string" },
        baseline: { type: "string" },
        "update-baseline": { type: "boolean", default: false },
        "allow-increase": { type: "boolean", default: false },
        "forbid-get-by-text": { type: "boolean", default: false },
        "no-e2e-text": { type: "boolean", default: false },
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
      "Usage: node audit-test-selectors.mjs [--root <dir>] [--dirs <csv>] [--baseline <file>] [--update-baseline [--allow-increase]] [--forbid-get-by-text] [--no-e2e-text] [--format text|json]",
    );
    process.exit(0);
  }
  if (values["update-baseline"] && !values.baseline) {
    console.error("--update-baseline requires --baseline <file>");
    process.exit(2);
  }

  const root = path.resolve(values.root);
  const baselinePath = values.baseline ? path.resolve(root, values.baseline) : null;
  let baseline = null;
  if (baselinePath && fs.existsSync(baselinePath)) {
    try {
      baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
    } catch (error) {
      console.error(`Failed to parse baseline: ${error.message}`);
      process.exit(2);
    }
  } else if (baselinePath && !values["update-baseline"]) {
    console.error(`Baseline file not found: ${baselinePath}`);
    process.exit(2);
  }

  const dirs = values.dirs ? values.dirs.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
  const result = runTestSelectorAudit({
    root,
    dirs,
    baseline,
    checkE2eTextSelectors: !values["no-e2e-text"],
    forbidGetByText: values["forbid-get-by-text"],
  });

  if (values["update-baseline"]) {
    const update = writeBaseline(baselinePath, baseline, result.countsByFile, values["allow-increase"]);
    if (!update.ok) {
      console.error(update.error);
      process.exit(1);
    }
    console.log(`Updated selector baseline (${update.count} file(s)) at ${values.baseline}.`);
    process.exit(0);
  }

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`Test selector audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`Test selector audit passed (${result.checkedFiles} test file(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
