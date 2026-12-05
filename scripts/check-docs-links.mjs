import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const docFiles = [
  "README.md",
  "README.zh-CN.md",
  "AGENTS.md",
  ...fs
    .readdirSync(path.join(repoRoot, "docs"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => path.join("docs", name)),
];

const linkPattern = /\[[^\]]*\]\(([^)]+)\)/gu;
const backtickPathPattern =
  /`((?:\.\.\/)?(?:(?:src|src-tauri|python|docs|scripts)\/[A-Za-z0-9._/-]+|DESIGN\.md))`/gu;
const bannedStaleTokens = [
  "DESIGN.md",
  "background-tasks.md",
  "secrets.md",
  "src-tauri/permissions/",
  "embedding-spec-v1.txt",
  "agent-plugins/knowledge-work",
  "spaces/nodes/content_size.rs",
  "knovum-inference`",
  "agent-extensions.json",
  "180 non-blank",
  "180 nonblank",
];

const failures = [];

function stripFencedCodeBlocks(text) {
  return text.replace(/^```[\s\S]*?^```$/gmu, "");
}

function checkRelativeLink(docFile, rawTarget) {
  const target = rawTarget.trim().split(/\s+/u)[0];
  if (
    !target ||
    target.startsWith("#") ||
    /^(?:https?|mailto|file):/iu.test(target) ||
    target.includes("<") ||
    target.includes("*")
  ) {
    return;
  }
  const cleanTarget = target.split("#")[0].split("?")[0];
  if (!cleanTarget) return;
  const resolved = path.resolve(path.dirname(path.join(repoRoot, docFile)), cleanTarget);
  if (!fs.existsSync(resolved)) {
    failures.push(`${docFile}: broken link -> ${rawTarget}`);
  }
}

for (const docFile of docFiles) {
  const fullPath = path.join(repoRoot, docFile);
  if (!fs.existsSync(fullPath)) continue;
  const raw = fs.readFileSync(fullPath, "utf8");
  const content = stripFencedCodeBlocks(raw);

  for (const match of content.matchAll(linkPattern)) {
    checkRelativeLink(docFile, match[1]);
  }

  for (const match of content.matchAll(backtickPathPattern)) {
    const candidate = match[1].replace(/[.,:;)]+$/u, "");
    if (
      candidate.includes("*") ||
      candidate.includes("<") ||
      candidate.includes("{") ||
      candidate.endsWith("/") ||
      candidate.startsWith("src-tauri/target/") ||
      candidate.startsWith("python/.venv")
    ) {
      continue;
    }
    const base = candidate.startsWith("../") ? path.dirname(fullPath) : repoRoot;
    const resolved = path.resolve(base, candidate);
    if (!fs.existsSync(resolved)) {
      failures.push(`${docFile}: missing referenced path -> \`${candidate}\``);
    }
  }

  for (const token of bannedStaleTokens) {
    if (content.includes(token)) {
      failures.push(`${docFile}: stale reference -> ${token}`);
    }
  }
}

if (failures.length > 0) {
  console.error(`Documentation link check failed with ${failures.length} issue(s):`);
  for (const failure of failures) {
    console.error(`  - ${failure}`);
  }
  process.exit(1);
}

console.log(`Documentation link check passed (${docFiles.length} files).`);
