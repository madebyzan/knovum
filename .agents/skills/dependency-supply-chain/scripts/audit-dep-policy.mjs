import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

function addFinding(findings, file, rule, message) {
  findings.push({ file, rule, message });
}

function isExactVersion(spec) {
  return typeof spec === "string" && spec.length > 0 && !/^(?:\^|~|>|<|\*|latest|next)/u.test(spec.trim());
}

function checkPackageJson(root, policy, findings) {
  const pkgPath = path.join(root, "package.json");
  if (!fs.existsSync(pkgPath)) return;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const deps = pkg.dependencies ?? {};
  const allDeps = { ...deps, ...(pkg.devDependencies ?? {}) };

  for (const banned of policy.bannedPackages ?? []) {
    if (Object.hasOwn(allDeps, banned)) {
      addFinding(findings, "package.json", "banned-package", `forbidden package "${banned}" is declared`);
    }
  }

  for (const name of policy.exactPinnedPackages ?? []) {
    const spec = allDeps[name];
    if (spec && !isExactVersion(spec)) {
      addFinding(findings, "package.json", "exact-pin-required", `"${name}" must be exact-pinned (found "${spec}")`);
    }
  }

  for (const prefix of policy.alignedGroups ?? []) {
    const matched = Object.entries(allDeps).filter(([name]) => name.startsWith(prefix));
    if (matched.length === 0) continue;
    const versions = new Set(matched.map(([, spec]) => spec));
    if (versions.size > 1) {
      addFinding(
        findings,
        "package.json",
        "aligned-group-version",
        `packages matching "${prefix}*" must share one version (found: ${[...versions].join(", ")})`,
      );
    }
    if (policy.exactPinAlignedGroups !== false) {
      for (const [name, spec] of matched) {
        if (!isExactVersion(spec)) {
          addFinding(findings, "package.json", "aligned-group-exact-pin", `"${name}" in group "${prefix}*" must be exact-pinned (found "${spec}")`);
        }
      }
    }
  }
}

function checkDenyToml(root, policy, findings) {
  const rel = policy.denyTomlPath ?? "deny.toml";
  const full = path.resolve(root, rel);
  if (!fs.existsSync(full)) return;
  const raw = fs.readFileSync(full, "utf8");
  const advisoriesMatch = raw.match(/\[advisories\]([\s\S]*?)(?=\n\[|$)/u);
  if (!advisoriesMatch) return;
  const ignoreMatch = advisoriesMatch[1].match(/\bignore\s*=\s*\[([\s\S]*?)\]/u);
  if (!ignoreMatch) return;

  for (const line of ignoreMatch[1].split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (/^"[A-Z]+-[0-9-]+",?$/u.test(trimmed)) {
      addFinding(findings, rel, "deny-ignore-requires-reason", `advisory ignore ${trimmed} must use { id = ..., reason = ... }`);
    } else if (trimmed.startsWith("{") && !/\breason\s*=\s*"[^"]+"/u.test(trimmed)) {
      addFinding(findings, rel, "deny-ignore-requires-reason", `advisory ignore entry is missing a non-empty reason: ${trimmed}`);
    }
  }
}

function checkLockfilesAndLicenses(root, policy, findings) {
  for (const lockfile of policy.requiredLockfiles ?? []) {
    if (!fs.existsSync(path.resolve(root, lockfile))) {
      addFinding(findings, lockfile, "missing-lockfile", `required lockfile "${lockfile}" is missing`);
    }
  }

  const rootLicenseRel = policy.rootLicense ?? "LICENSE";
  const rootLicenseFull = path.resolve(root, rootLicenseRel);
  if (policy.licenseMirrors?.length && fs.existsSync(rootLicenseFull)) {
    const expected = fs.readFileSync(rootLicenseFull);
    for (const mirror of policy.licenseMirrors) {
      const mirrorFull = path.resolve(root, mirror);
      if (!fs.existsSync(mirrorFull)) {
        addFinding(findings, mirror, "license-mirror-missing", `license mirror "${mirror}" is missing`);
      } else if (Buffer.compare(expected, fs.readFileSync(mirrorFull)) !== 0) {
        addFinding(findings, mirror, "license-mirror-mismatch", `"${mirror}" does not match ${rootLicenseRel}`);
      }
    }
  }

  if (policy.requireMinimumReleaseAge) {
    const wsPath = path.join(root, "pnpm-workspace.yaml");
    if (!fs.existsSync(wsPath) || !/^\s*minimumReleaseAge\s*:/mu.test(fs.readFileSync(wsPath, "utf8"))) {
      addFinding(findings, "pnpm-workspace.yaml", "missing-release-age-cooldown", "pnpm-workspace.yaml must declare minimumReleaseAge");
    }
  }
}

export function runDepPolicyAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const findings = [];
  checkPackageJson(root, options, findings);
  checkDenyToml(root, options, findings);
  checkLockfilesAndLicenses(root, options, findings);
  return { findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        config: { type: "string" },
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
    console.log("Usage: node audit-dep-policy.mjs [--root <dir>] [--config <file>] [--format text|json]");
    process.exit(0);
  }

  let policy = {};
  if (values.config) {
    try {
      policy = JSON.parse(fs.readFileSync(path.resolve(values.root, values.config), "utf8"));
    } catch (error) {
      console.error(`Failed to load config: ${error.message}`);
      process.exit(2);
    }
  }

  const result = runDepPolicyAudit({ ...policy, root: values.root });
  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`Dependency policy audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log("Dependency policy audit passed.");
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
