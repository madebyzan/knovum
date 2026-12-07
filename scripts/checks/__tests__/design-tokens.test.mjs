import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { checkDesignTokens, loadDesignTokenIndex } from "../frontend/design-tokens.mjs";

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "knovum-token-audit-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

const SAMPLE_TOKENS = `
:root {
  --knovum-control-height-md: 2rem;
}
@theme static {
  --color-surface-raised: white;
  --color-surface-muted: #f4f4f5;
  --color-fg-primary: #111;
  --color-fg-tertiary: #666;
  --color-stroke-default: #ddd;
}
`;

test("allows declared tokens and flags hallucinated surface/fg/stroke and --knovum-* variables", () => {
  const goodSource =
    '<template><div class="h-(--knovum-control-height-md) border-stroke-default bg-surface-raised text-fg-primary" style="color: var(--knovum-space-grid-color)" /></template>\n';
  const badSource =
    '<template><div class="h-(--knovum-control-height) border-stroke-ghost bg-surface-subtle text-fg-muted" /></template>\n';
  const root = makeTempRepo({
    "src/styles/tokens.css": SAMPLE_TOKENS,
    "src/features/spaces/space-tokens.css": ":root { --knovum-space-grid-color: #ccc; }\n",
  });
  try {
    const declared = loadDesignTokenIndex(root);
    const violations = [];
    checkDesignTokens("src/shared/ui/GoodView.vue", goodSource, declared, violations);
    checkDesignTokens("src/shared/ui/BadView.vue", badSource, declared, violations);
    assert.equal(violations.length, 4);
    const joined = violations.join("\n");
    assert.ok(joined.includes('unknown design token "surface-subtle"'));
    assert.ok(joined.includes('unknown design token "fg-muted"'));
    assert.ok(joined.includes('unknown design token "stroke-ghost"'));
    assert.ok(joined.includes('unknown CSS custom property "--knovum-control-height"'));
    assert.equal(joined.includes("GoodView.vue"), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
