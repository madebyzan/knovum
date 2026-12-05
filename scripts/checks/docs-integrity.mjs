import path from "node:path";

import { runDocsIntegrityCheck } from "../../.agents/skills/architecture-guardrails/scripts/check-docs-integrity.mjs";

const repoRoot = path.resolve(import.meta.dirname, "../..");

const result = runDocsIntegrityCheck({
  root: repoRoot,
  docs: ["README.md", "README.zh-CN.md", "AGENTS.md", "CONTRIBUTING.md", "docs", "scripts/README.md", ".agents/skills"],
  pathRoots: ["src", "src-tauri", "python", "scripts", "docs", ".agents"],
  ignoreFiles: ["docs/engineering/agent-skills-audit.md"],
  bannedTerms: [
    "agent-plugins/knowledge-work",
    "spaces/nodes/content_size.rs",
    "knovum-inference`",
    "agent-extensions.json",
    "180 non-blank",
    "180 nonblank",
  ],
});

if (result.findings.length > 0) {
  console.error(`Docs integrity check failed with ${result.findings.length} issue(s):`);
  for (const item of result.findings) console.error(`  - ${item.file}: ${item.message}`);
  process.exit(1);
}

console.log(`Docs integrity check passed (${result.checkedFiles} file(s)).`);
