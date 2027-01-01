import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const IGNORE_DIRS = new Set([".git", "node_modules", "dist", "build", "target", ".venv"]);
const LINK_PATTERN = /\[[^\]]*\]\(([^)]+)\)/gu;

export const KNOVUM_DOCS_CONFIG = {
  docs: [
    "README.md",
    "README.zh-CN.md",
    "AGENTS.md",
    "DESIGN.md",
    "CONTRIBUTING.md",
    "CODE_OF_CONDUCT.md",
    "PRIVACY.md",
    "SECURITY.md",
    "SUPPORT.md",
    "browser-extension/README.md",
    "python/README.md",
    "scripts/README.md",
    "src/locales/README.md",
    "src-tauri/resources/bundled-runtime/README.md",
    ".agents/skills",
  ],
  pathRoots: ["src", "src-tauri", "python", "browser-extension", "scripts", ".agents", "tests"],
  bannedTerms: [
    "agent-plugins/knowledge-work",
    "spaces/nodes/content_size.rs",
    "knovum-inference`",
    "agent-extensions.json",
    "180 non-blank",
    "180 nonblank",
  ],
};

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
  if (fs.statSync(full).isFile()) {
    if (full.endsWith(".md")) out.add(toPosix(root, full));
    return;
  }
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORE_DIRS.has(entry.name)) collectMarkdownFiles(root, path.join(entryPath, entry.name), out);
    } else if (entry.name.endsWith(".md")) {
      out.add(toPosix(root, path.join(full, entry.name)));
    }
  }
}

function shouldSkipLink(target) {
  return (
    !target ||
    target.startsWith("#") ||
    /^(?:https?|mailto|file|data):/iu.test(target) ||
    /[*<{]/u.test(target)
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
    if (!fs.existsSync(path.resolve(docDir, cleanTarget))) {
      findings.push({ file: docFile, message: `broken relative link -> ${rawTarget}` });
    }
  }
}

function checkBacktickPaths({ root, pathPattern, docFile, content, findings }) {
  if (!pathPattern) return;
  const docDir = path.dirname(path.join(root, docFile));
  for (const match of content.matchAll(pathPattern)) {
    const candidate = match[1].replace(/[.,:;)]+$/u, "");
    if (/[*<{]/u.test(candidate)) continue;
    if (candidate.split("/").some((segment) => IGNORE_DIRS.has(segment))) continue;
    const base = candidate.startsWith("../") ? docDir : root;
    if (!fs.existsSync(path.resolve(base, candidate))) {
      findings.push({ file: docFile, message: `missing referenced path -> \`${candidate}\`` });
    }
  }
}

function matchesBannedTerm(content, term) {
  if (/^[A-Za-z0-9_-]+$/u.test(term)) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    return new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`, "u").test(content);
  }
  return content.includes(term);
}

function checkBannedTerms(bannedTerms, docFile, content, findings) {
  for (const term of bannedTerms) {
    if (matchesBannedTerm(content, term)) {
      findings.push({ file: docFile, message: `retired term -> ${term}` });
    }
  }
}

export function runDocsIntegrityCheck({
  root = path.resolve(import.meta.dirname, "../.."),
  docs = KNOVUM_DOCS_CONFIG.docs,
  pathRoots = KNOVUM_DOCS_CONFIG.pathRoots,
  bannedTerms = KNOVUM_DOCS_CONFIG.bannedTerms,
} = {}) {
  const repoRoot = path.resolve(root);
  const docSet = new Set();
  for (const entry of docs) collectMarkdownFiles(repoRoot, entry, docSet);
  const docFiles = [...docSet].toSorted();

  const escapedRoots = pathRoots
    .filter(Boolean)
    .map((segment) => segment.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  const pathPattern =
    escapedRoots.length > 0
      ? new RegExp("`((?:\\.\\.\\/)?(?:" + escapedRoots.join("|") + ")\\/[A-Za-z0-9._\\/-]+)`", "gu")
      : null;

  const findings = [];
  for (const docFile of docFiles) {
    const content = stripFencedCodeBlocks(fs.readFileSync(path.join(repoRoot, docFile), "utf8"));
    checkRelativeLinks(repoRoot, docFile, stripInlineCodeSpans(content), findings);
    checkBacktickPaths({ root: repoRoot, pathPattern, docFile, content, findings });
    checkBannedTerms(bannedTerms, docFile, content, findings);
  }
  return { checkedFiles: docFiles.length, findings };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const docsReport = runDocsIntegrityCheck();
  if (docsReport.findings.length > 0) {
    console.error(`Docs integrity check failed with ${docsReport.findings.length} issue(s):`);
    for (const finding of docsReport.findings) console.error(`  - ${finding.file}: ${finding.message}`);
    process.exit(1);
  }
  console.log(`Docs integrity check passed (${docsReport.checkedFiles} file(s)).`);
}
