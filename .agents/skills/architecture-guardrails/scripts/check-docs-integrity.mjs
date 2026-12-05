import { enforceFormatOption, isMainModule, loadConfigSection, parseCliArgs, printJson } from "./lib/cli.mjs";
import { splitCsv } from "./lib/csv.mjs";
import { runDocsIntegrityCheck } from "./lib/docs-checks.mjs";

export { runDocsIntegrityCheck };

const CLI_OPTIONS = {
  root: { type: "string", default: "." },
  config: { type: "string" },
  docs: { type: "string" },
  "path-roots": { type: "string" },
  banned: { type: "string" },
  format: { type: "string", default: "text" },
  help: { type: "boolean", default: false },
};

const HELP_TEXT =
  "Usage: node check-docs-integrity.mjs [--root <dir>] [--config <file>] [--docs <csv>] [--path-roots <csv>] [--banned <csv>] [--format text|json]";

function resolveDocsRequest(values, fileConfig) {
  return {
    ...fileConfig,
    root: values.root,
    docs: splitCsv(values.docs) ?? fileConfig.docs,
    pathRoots: splitCsv(values["path-roots"]) ?? fileConfig.pathRoots,
    bannedTerms: [...(fileConfig.bannedTerms ?? []), ...(splitCsv(values.banned) ?? [])],
  };
}

function reportDocsIntegrity(result) {
  if (result.findings.length > 0) {
    console.error(`Documentation integrity check failed with ${result.findings.length} issue(s):`);
    for (const item of result.findings) console.error(`  - ${item.file}: ${item.message}`);
  } else {
    console.log(`Documentation integrity check passed (${result.checkedFiles} file(s)).`);
  }
}

function main() {
  const values = parseCliArgs(CLI_OPTIONS);
  enforceFormatOption(values, HELP_TEXT);
  const fileConfig = loadConfigSection(values, "docsIntegrity", "Failed to read config");
  const result = runDocsIntegrityCheck(resolveDocsRequest(values, fileConfig));
  if (values.format === "json") printJson(result);
  else reportDocsIntegrity(result);
  process.exit(result.findings.length > 0 ? 1 : 0);
}

if (isMainModule(import.meta.url)) main();
