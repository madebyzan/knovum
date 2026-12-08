import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  composeReleaseNotes,
  extractPrReleaseNotes,
  stripGitHubFooter,
  syncUpdaterManifest,
} from "../release-notes.mjs";

test("extractPrReleaseNotes reads only the canonical ## Release notes section", () => {
  assert.deepEqual(
    extractPrReleaseNotes(
      "## Summary\nDetails.\n\n## Release notes\n<!-- comment -->\n- [AI & Agents] Added streaming cancel.\n- [Bug Fix] Fixed empty query crash.\n",
    ),
    [
      { section: "Features", area: "AI & Agents", text: "Added streaming cancel." },
      { section: "Bug Fixes", area: null, text: "Fixed empty query crash." },
    ],
  );

  assert.deepEqual(extractPrReleaseNotes("## Release notes\n\nN/A\n"), []);
  assert.deepEqual(extractPrReleaseNotes("## Summary\nNo release notes section.\n"), []);
});

test("composeReleaseNotes produces structured sections and keeps updater notes free of Full Changelog", () => {
  const rendered = composeReleaseNotes({
    repository: "madebyzan/knovum",
    tag: "v0.6.0",
    previousTag: "v0.5.1",
    prs: [
      {
        number: 310,
        author: { login: "madebyzan" },
        body: "## Release notes\n\n- [AI & Agents] Added streaming cancel support.\n- [Bug Fix] Fixed crash on empty search query.\n",
      },
      {
        number: 314,
        author: { login: "alice" },
        body: "## Release notes\n\n- [Security] Hardened archive extraction path checks.\n",
      },
    ],
  });

  assert.match(
    rendered.updaterNotes,
    /## Features\n\n### AI & Agents\n\n- Added streaming cancel support\. \(\[#310\]/u,
  );
  assert.match(rendered.updaterNotes, /## Bug Fixes\n\n- Fixed crash on empty search query\. \(\[#310\]/u);
  assert.match(
    rendered.updaterNotes,
    /## Security\n\n- Hardened archive extraction path checks\. \(\[#314\].*; thanks \[alice\]/u,
  );
  assert.equal(rendered.updaterNotes.includes("Full Changelog"), false);
  assert.match(
    rendered.githubNotes,
    /\*\*Full Changelog\*\*: https:\/\/github\.com\/madebyzan\/knovum\/compare\/v0\.5\.1\.\.\.v0\.6\.0/u,
  );
});

test("syncUpdaterManifest syncs polished GitHub Release text into latest.json and refreshes SHA256SUMS", () => {
  const dir = mkdtempSync(join(tmpdir(), "knovum-sync-updater-"));
  try {
    const latestJsonPath = join(dir, "latest.json");
    const checksumsPath = join(dir, "SHA256SUMS.txt");
    writeFileSync(latestJsonPath, JSON.stringify({ version: "0.6.0", notes: "old", platforms: {} }));
    writeFileSync(checksumsPath, "deadbeef  Knovum_0.6.0_aarch64.dmg\n00000000  latest.json\n");

    const publishedBody = [
      "This release brings faster canvas zoom and streaming cancel.",
      "",
      "## Features",
      "",
      "### AI & Agents",
      "",
      "- Added streaming cancel support. ([#310](https://github.com/madebyzan/knovum/pull/310))",
      "",
      "**Full Changelog**: https://github.com/madebyzan/knovum/compare/v0.5.1...v0.6.0",
    ].join("\n");

    assert.equal(stripGitHubFooter(publishedBody).includes("Full Changelog"), false);
    const updated = syncUpdaterManifest({ releaseBody: publishedBody, latestJsonPath, checksumsPath });
    assert.equal(updated.notes.startsWith("This release brings faster canvas zoom"), true);
    assert.equal(updated.notes.includes("Full Changelog"), false);

    const checksums = readFileSync(checksumsPath, "utf8");
    assert.match(checksums, /^deadbeef  Knovum_0\.6\.0_aarch64\.dmg$/mu);
    assert.equal(checksums.includes("00000000  latest.json"), false);
    assert.match(checksums, /^[0-9a-f]{64}  latest\.json$/mu);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
