import fs from "node:fs";
import path from "node:path";

export function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

export function collectRsFiles(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || entry.name === "target" || entry.name === "tests") continue;
      collectRsFiles(full, out);
    } else if (
      entry.name.endsWith(".rs") &&
      !entry.name.endsWith("tests.rs") &&
      !entry.name.endsWith("_tests.rs")
    ) {
      out.push(full);
    }
  }
}
