import path from "node:path";

import { runDocsIntegrityCheck } from "../../.agents/skills/architecture-guardrails/scripts/check-docs-integrity.mjs";

const repoRoot = path.resolve(import.meta.dirname, "../..");

const docsReport = runDocsIntegrityCheck({
  root: repoRoot,
  docs: [
    "README.md",
    "README.zh-CN.md",
    "AGENTS.md",
    "CONTRIBUTING.md",
    "docs",
    "scripts/README.md",
    ".agents/skills",
  ],
  pathRoots: ["src", "src-tauri", "python", "scripts", "docs", ".agents"],
  bannedTerms: [
    "agent-plugins/knowledge-work",
    "spaces/nodes/content_size.rs",
    "knovum-inference`",
    "agent-extensions.json",
    "180 non-blank",
    "180 nonblank",
  ],
});

if (docsReport.findings.length > 0) {
  console.error(`Docs integrity check failed with ${docsReport.findings.length} issue(s):`);
  for (const finding of docsReport.findings) console.error(`  - ${finding.file}: ${finding.message}`);
  process.exit(1);
}

console.log(`Docs integrity check passed (${docsReport.checkedFiles} file(s)).`);
