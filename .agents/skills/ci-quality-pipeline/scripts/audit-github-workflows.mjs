import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const FLOATING_ACTION_REF = /uses:\s*([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?)@(main|master|HEAD)\b/gu;
const ADVISORY_AUDIT_PATTERN =
  /\b(?:pnpm|npm|yarn)\b[^\n]*\baudit\b|\buv\s+audit\b|\bpip-audit\b|\bcargo\s+audit\b|\bcargo\s+deny\b[^\n]*\badvisories\b/gu;

function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

function isPullRequestWorkflow(source) {
  return /^\s*pull_request(?:_target)?\s*:/mu.test(source) || /\bon:\s*\[[^\]]*\bpull_request\b/u.test(source);
}

function checkWorkflowFile(rel, source, findings) {
  if (!/^permissions\s*:/mu.test(source)) {
    findings.push({
      file: rel,
      rule: "explicit-token-permissions",
      message: "workflow is missing top-level `permissions:` declaration",
    });
  }

  for (const match of source.matchAll(FLOATING_ACTION_REF)) {
    findings.push({
      file: rel,
      rule: "no-floating-action-ref",
      message: `action "${match[1]}@${match[2]}" uses a floating branch ref; pin a release tag or commit SHA`,
    });
  }

  if (isPullRequestWorkflow(source)) {
    for (const match of source.matchAll(ADVISORY_AUDIT_PATTERN)) {
      findings.push({
        file: rel,
        rule: "pr-deterministic-gate",
        message: `PR workflow runs external advisory audit ("${match[0].trim()}"); move advisory audits to scheduled security and release workflows`,
      });
    }
  }
}

export function runWorkflowAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const workflowsDir = path.resolve(root, options.workflowsDir ?? ".github/workflows");
  const findings = [];
  let checkedFiles = 0;

  if (!fs.existsSync(workflowsDir)) {
    return { checkedFiles: 0, findings: [] };
  }

  for (const entry of fs.readdirSync(workflowsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:ya?ml)$/u.test(entry.name)) continue;
    const full = path.join(workflowsDir, entry.name);
    const rel = toPosix(root, full);
    checkedFiles += 1;
    checkWorkflowFile(rel, fs.readFileSync(full, "utf8"), findings);
  }

  return { checkedFiles, findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        "workflows-dir": { type: "string", default: ".github/workflows" },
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
    console.log("Usage: node audit-github-workflows.mjs [--root <dir>] [--workflows-dir <dir>] [--format text|json]");
    process.exit(0);
  }

  const result = runWorkflowAudit({ root: values.root, workflowsDir: values["workflows-dir"] });
  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`Workflow audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`Workflow audit passed (${result.checkedFiles} file(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
