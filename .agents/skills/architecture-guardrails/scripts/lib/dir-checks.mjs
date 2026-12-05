import { severityFinding } from "./findings.mjs";

function checkJunkOrStrictDir(ctx, entryName, rel) {
  const { rules } = ctx;
  if (rules.junkDirs.has(entryName)) {
    ctx.findings.push(
      severityFinding(
        rules.smellSeverity,
        rel,
        "no-catchall-dir",
        `avoid catch-all junk-drawer directory "${entryName}"`,
      ),
    );
  } else if (rules.strictDirs.has(entryName)) {
    ctx.findings.push(
      severityFinding(
        "error",
        rel,
        "no-strict-banned-dir",
        `strict-modular forbids directory "${entryName}"`,
      ),
    );
  }
}

function checkFeatureComponentsDir(ctx, entryName, rel) {
  if (!ctx.rules.forbidFeatureComponentsDir || entryName !== "components") return;
  if (!rel.startsWith(ctx.rules.featuresPrefix)) return;
  ctx.findings.push(
    severityFinding(
      "error",
      rel,
      "no-feature-components-dir",
      'forbidden generic "components/" inside feature; prefer "presentation/"',
    ),
  );
}

function checkUnauthorizedCoreDir(ctx, entryName, rel) {
  if (!ctx.rules.forbidUnauthorizedCoreDir || entryName !== "core") return;
  if (ctx.rules.allowedCoreDirs.has(rel)) return;
  ctx.findings.push(severityFinding("error", rel, "unauthorized-core-dir", 'unauthorized "core/" directory'));
}

export function checkDirName(ctx, entryName, rel) {
  checkJunkOrStrictDir(ctx, entryName, rel);
  checkFeatureComponentsDir(ctx, entryName, rel);
  checkUnauthorizedCoreDir(ctx, entryName, rel);
}
