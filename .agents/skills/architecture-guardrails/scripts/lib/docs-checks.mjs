import fs from "node:fs";
import path from "node:path";

import { toPosix } from "./path-format.mjs";

const DEFAULT_PATH_ROOTS = [
  "src",
  "docs",
  "scripts",
  "packages",
  "apps",
  "crates",
  "python",
  "tests",
  "src-tauri",
];
const DEFAULT_IGNORE_DIRS = new Set([".git", "node_modules", "dist", "build", "target", ".venv"]);
const LINK_PATTERN = /\[[^\]]*\]\(([^)]+)\)/gu;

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
  return [...found].toSorted();
}

function normalizeBannedTerms(rawTerms) {
  return rawTerms.map((item) =>
    typeof item === "string"
      ? { term: item, replacement: null }
      : { term: item.term, replacement: item.replacement ?? null },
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
  const escaped = pathRoots.filter(Boolean).map((segment) => segment.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  if (escaped.length === 0) return null;
  return new RegExp("`((?:\\.\\.\\/)?(?:" + escaped.join("|") + ")\\/[A-Za-z0-9._\\/-]+)`", "gu");
}

function isSkippablePathCandidate(candidate) {
  return (
    candidate.includes("*") ||
    candidate.includes("<") ||
    candidate.includes("{") ||
    candidate.endsWith("/") ||
    // Generated directories exist locally but are absent on fresh CI clones, and are never
    // scanned as docs (see collectMarkdownFiles), so referencing them must not fail the check.
    candidate.split("/").some((segment) => DEFAULT_IGNORE_DIRS.has(segment))
  );
}

function checkBacktickPaths(ctx, docFile, content, findings) {
  if (!ctx.pathPattern) return;
  const docDir = path.dirname(path.join(ctx.root, docFile));
  for (const match of content.matchAll(ctx.pathPattern)) {
    const candidate = match[1].replace(/[.,:;)]+$/u, "");
    if (isSkippablePathCandidate(candidate)) continue;
    if (ctx.ignorePrefixes.some((prefix) => candidate.startsWith(prefix))) continue;
    const base = candidate.startsWith("../") ? docDir : ctx.root;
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

function checkBannedTerms(ctx, docFile, content, findings) {
  if (ctx.allowBannedInFiles.has(docFile)) return;
  for (const { term, replacement } of ctx.bannedTerms) {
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

function resolveDocsSettings(root, options) {
  const pathRoots = options.pathRoots?.length
    ? options.pathRoots
    : DEFAULT_PATH_ROOTS.filter((dir) => fs.existsSync(path.join(root, dir)));
  return {
    root,
    pathPattern: options.checkBacktickPaths === false ? null : buildBacktickPathPattern(pathRoots),
    ignorePrefixes: options.ignorePathPrefixes ?? [],
    bannedTerms: normalizeBannedTerms(options.bannedTerms ?? []),
    allowBannedInFiles: new Set(options.allowBannedInFiles ?? []),
  };
}

function collectDocSet(root, options) {
  const docSet = new Set();
  if (options.docs?.length) {
    for (const entry of options.docs) collectMarkdownFiles(root, entry, docSet);
  } else {
    for (const doc of discoverDefaultDocs(root)) docSet.add(doc);
  }
  const ignoreFiles = new Set(options.ignoreFiles ?? []);
  return [...docSet].filter((docFile) => !ignoreFiles.has(docFile)).toSorted();
}

function auditDocFile(ctx, docFile, findings) {
  const fullPath = path.join(ctx.root, docFile);
  if (!fs.existsSync(fullPath)) return;
  const content = stripFencedCodeBlocks(fs.readFileSync(fullPath, "utf8"));
  checkRelativeLinks(ctx.root, docFile, stripInlineCodeSpans(content), findings);
  checkBacktickPaths(ctx, docFile, content, findings);
  checkBannedTerms(ctx, docFile, content, findings);
}

export function runDocsIntegrityCheck(options) {
  const root = path.resolve(options.root ?? ".");
  const ctx = resolveDocsSettings(root, options);
  const docFiles = collectDocSet(root, options);
  const findings = [];
  for (const docFile of docFiles) auditDocFile(ctx, docFile, findings);
  return { checkedFiles: docFiles.length, findings };
}
