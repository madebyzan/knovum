import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));

function definitions(directory) {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.ya?ml$/u.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

// Workflows only run on GitHub, so a moved script otherwise fails the first release that needs it.
test("workflows and composite actions only reference repository scripts that exist", () => {
  const missing = [];
  for (const file of definitions(join(root, ".github"))) {
    for (const [, script] of readFileSync(file, "utf8").matchAll(/(scripts\/[\w./-]+\.mjs)/gu)) {
      if (!existsSync(join(root, script))) missing.push(`${file.slice(root.length)} -> ${script}`);
    }
  }
  assert.deepEqual(missing, []);
});
