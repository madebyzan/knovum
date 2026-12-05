import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_PATH_ROOTS = ["src", "docs", "scripts", "packages", "apps", "crates", "python", "tests", "src-tauri"];
const DEFAULT_IGNORE_DIRS = new Set([".git", "node_modules", "dist", "build", "target", ".venv"]);
const LINK_PATTERN = /\[[^\]]*\]\(([^)]+)\)/gu;

function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

function stripFencedCodeBlocks(text) {
  return text.replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gmu, "");
}

function stripInlineCodeSpans(text) {
  return text.replace(/`[^`\n]+`/gu, " ");
}

function collectMarkdownFiles(root, entryPath, out) {
  const full = path.resolve(root, entryPath);
  if (!fs.existsSync(full)) return;
  const stat = fs.statSync(full);
  if (stat.isFile()) {
    if (full.endsWith(".md")) out.add(toPosix(root, full));
    return;
  }
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!DEFAULT_IGNORE_DIRS.has(entry.name)) {
        collectMarkdownFiles(root, path.join(entryPath, entry.name), out);
      }
    } else if (entry.name.endsWith(".md")) {
      out.add(toPosix(root, path.join(full, entry.name)));
    }
  }
}

function discoverDefaultDocs(root) {
  const found = new Set();
  for (const name of ["README.md", "AGENTS.md", "CONTRIBUTING.md"]) {
    if (fs.existsSync(path.join(root, name))) found.add(name);
  }
  collectMarkdownFiles(root, "docs", found);
  return [...found].sort();
}

function normalizeBannedTerms(rawTerms) {
  return rawTerms.map((item) =>
    typeof item === "string" ? { term: item, replacement: null } : { term: item.term, replacement: item.replacement ?? null },
  );
}

function matchesBannedTerm(content, term) {
  if (!term) return false;
  if (/^[A-Za-z0-9_-]+$/u.test(term)) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    return new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`, "u").test(content);
  }
  return content.includes(term);
}

function shouldSkipLink(target) {
  return (
    !target ||
    target.startsWith("#") ||
    /^(?:https?|mailto|file|data):/iu.test(target) ||
    target.includes("<") ||
    target.includes("*") ||
    target.includes("{")
  );
}

function safeDecode(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function checkRelativeLinks(root, docFile, contentWithoutInlineCode, findings) {
  const docDir = path.dirname(path.join(root, docFile));
  for (const match of contentWithoutInlineCode.matchAll(LINK_PATTERN)) {
    const rawTarget = match[1].trim();
    const target = rawTarget.split(/\s+/u)[0];
    if (shouldSkipLink(target)) continue;
    const cleanTarget = safeDecode(target.split("#")[0].split("?")[0]);
    if (!cleanTarget) continue;
    const resolved = path.resolve(docDir, cleanTarget);
    if (!fs.existsSync(resolved)) {
      findings.push({
        file: docFile,
        kind: "broken-link",
        target: rawTarget,
        message: `broken relative link -> ${rawTarget}`,
      });
    }
  }
}

function buildBacktickPathPattern(pathRoots) {
  const escaped = pathRoots
    .filter(Boolean)
    .map((segment) => segment.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  if (escaped.length === 0) return null;
  return new RegExp("`((?:\\.\\.\\/)?(?:" + escaped.join("|") + ")\\/[A-Za-z0-9._\\/-]+)`", "gu");
}

function checkBacktickPaths(root, docFile, content, pathPattern, ignorePrefixes, findings) {
  if (!pathPattern) return;
  const docDir = path.dirname(path.join(root, docFile));
  for (const match of content.matchAll(pathPattern)) {
    const candidate = match[1].replace(/[.,:;)]+$/u, "");
    if (
      candidate.includes("*") ||
      candidate.includes("<") ||
      candidate.includes("{") ||
      candidate.endsWith("/") ||
      ignorePrefixes.some((prefix) => candidate.startsWith(prefix))
    ) {
      continue;
    }
    const base = candidate.startsWith("../") ? docDir : root;
    const resolved = path.resolve(base, candidate);
    if (!fs.existsSync(resolved)) {
      findings.push({
        file: docFile,
        kind: "missing-path",
        target: candidate,
        message: `missing referenced path -> \`${candidate}\``,
      });
    }
  }
}

function checkBannedTerms(docFile, content, bannedTerms, allowBannedInFiles, findings) {
  if (allowBannedInFiles.has(docFile)) return;
  for (const { term, replacement } of bannedTerms) {
    if (!matchesBannedTerm(content, term)) continue;
    const hint = replacement ? ` (use \`${replacement}\`)` : "";
    findings.push({
      file: docFile,
      kind: "retired-term",
      target: term,
      message: `retired term -> ${term}${hint}`,
    });
  }
}

export function runDocsIntegrityCheck(options) {
  const root = path.resolve(options.root ?? ".");
  const docSet = new Set();
  if (options.docs?.length) {
    for (const entry of options.docs) collectMarkdownFiles(root, entry, docSet);
  } else {
    for (const doc of discoverDefaultDocs(root)) docSet.add(doc);
  }
  const ignoreFiles = new Set(options.ignoreFiles ?? []);
  const docFiles = [...docSet].filter((f) => !ignoreFiles.has(f)).sort();
  const pathRoots = options.pathRoots?.length
    ? options.pathRoots
    : DEFAULT_PATH_ROOTS.filter((dir) => fs.existsSync(path.join(root, dir)));
  const ignorePrefixes = options.ignorePathPrefixes ?? ["target/", "dist/", "src-tauri/target/"];
  const bannedTerms = normalizeBannedTerms(options.bannedTerms ?? []);
  const allowBannedInFiles = new Set(options.allowBannedInFiles ?? []);
  const pathPattern = options.checkBacktickPaths === false ? null : buildBacktickPathPattern(pathRoots);
  const findings = [];

  for (const docFile of docFiles) {
    const fullPath = path.join(root, docFile);
    if (!fs.existsSync(fullPath)) continue;
    const content = stripFencedCodeBlocks(fs.readFileSync(fullPath, "utf8"));
    checkRelativeLinks(root, docFile, stripInlineCodeSpans(content), findings);
    checkBacktickPaths(root, docFile, content, pathPattern, ignorePrefixes, findings);
    checkBannedTerms(docFile, content, bannedTerms, allowBannedInFiles, findings);
  }

  return { checkedFiles: docFiles.length, findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        config: { type: "string" },
        docs: { type: "string" },
        "path-roots": { type: "string" },
        banned: { type: "string" },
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
      "Usage: node check-docs-integrity.mjs [--root <dir>] [--config <file>] [--docs <csv>] [--path-roots <csv>] [--banned <csv>] [--format text|json]",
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
      fileConfig = parsed.docsIntegrity ?? parsed;
    } catch (error) {
      console.error(`Failed to read config: ${error.message}`);
      process.exit(2);
    }
  }

  const splitCsv = (raw) => (raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : null);
  const result = runDocsIntegrityCheck({
    ...fileConfig,
    root: values.root,
    docs: splitCsv(values.docs) ?? fileConfig.docs,
    pathRoots: splitCsv(values["path-roots"]) ?? fileConfig.pathRoots,
    bannedTerms: [...(fileConfig.bannedTerms ?? []), ...(splitCsv(values.banned) ?? [])],
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`Documentation integrity check failed with ${result.findings.length} issue(s):`);
    for (const item of result.findings) console.error(`  - ${item.file}: ${item.message}`);
  } else {
    console.log(`Documentation integrity check passed (${result.checkedFiles} file(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
