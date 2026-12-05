import { severityFinding } from "./findings.mjs";
import { maskJsCommentsAndStrings } from "./js-mask.mjs";

const SCRIPT_TAG = /<script\b([^>]*)>/gu;
const SCOPED_STYLE_TAG = /<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gu;

function checkVueScriptSetup(rel, source, findings) {
  for (const [, attrs] of source.matchAll(SCRIPT_TAG)) {
    if (!/\bsetup\b/u.test(attrs) || !/\blang=["']ts["']/u.test(attrs)) {
      findings.push(
        severityFinding("error", rel, "vue-script-setup-ts", 'Vue SFC must use <script setup lang="ts">'),
      );
    }
  }
}

function checkVueScopedApply(rel, source, findings) {
  for (const [, css] of source.matchAll(SCOPED_STYLE_TAG)) {
    if (/@apply\b/u.test(css)) {
      findings.push(
        severityFinding("error", rel, "no-scoped-apply", "@apply inside <style scoped> is forbidden"),
      );
    }
  }
}

export function checkVueContent(rel, source, rules, findings) {
  if (rules.requireVueScriptSetupTs) checkVueScriptSetup(rel, source, findings);
  if (rules.forbidScopedApply) checkVueScopedApply(rel, source, findings);
}

export function checkJsonDeepClone(rel, source, rules, findings) {
  if (!rules.forbidJsonDeepClone) return;
  if (!maskJsCommentsAndStrings(source).includes("JSON.parse(JSON.stringify(")) return;
  findings.push(
    severityFinding(
      "error",
      rel,
      "prefer-structured-clone",
      "use structuredClone instead of JSON.parse(JSON.stringify(...))",
    ),
  );
}

function customRuleApplies(rule, rel) {
  if (rule.includePrefix && !rel.startsWith(rule.includePrefix)) return false;
  if (rule.excludeFiles?.includes(rel)) return false;
  if (rule.excludePattern?.test(rel)) return false;
  return !rule.extensions?.length || rule.extensions.some((ext) => rel.endsWith(ext));
}

export function applyCustomRules(rel, source, rules, findings) {
  let maskedSource;
  for (const rule of rules.customRules) {
    if (!customRuleApplies(rule, rel)) continue;
    const scannedText = rule.mask ? (maskedSource ??= maskJsCommentsAndStrings(source)) : source;
    if (!rule.regex.test(scannedText)) continue;
    findings.push(
      severityFinding(
        rule.severity ?? "error",
        rel,
        rule.id ?? "custom-pattern",
        rule.message ?? `Matched ${rule.pattern}`,
      ),
    );
  }
}
