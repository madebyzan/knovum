import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const srcDir = path.join(repoRoot, "src");
const MAX_VUE_NON_BLANK_LINES = 280;

const violations = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "generated") continue;
      walk(full);
    } else if (entry.name.endsWith(".vue")) {
      const content = fs.readFileSync(full, "utf8");
      const nonBlank = content.split("\n").filter((line) => line.trim().length > 0).length;
      if (nonBlank > MAX_VUE_NON_BLANK_LINES) {
        violations.push(
          `${path.relative(repoRoot, full)}: ${nonBlank} non-blank lines (max ${MAX_VUE_NON_BLANK_LINES})`,
        );
      }
    }
  }
}

walk(srcDir);

if (violations.length > 0) {
  console.error(`Vue SFC size check failed with ${violations.length} violation(s):`);
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  process.exit(1);
}

console.log(`Vue SFC size check passed (max ${MAX_VUE_NON_BLANK_LINES} non-blank lines).`);
