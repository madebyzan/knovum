import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { createRunner } from "../stage-runner.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

test("rejects malformed command group nesting with a clear TypeError", async () => {
  const { runStage } = createRunner(REPO_ROOT);
  await assert.rejects(
    () => runStage("bad", [[process.execPath, ["-e", "process.exit(0)"]]]),
    /Expected \[command, args\[\]\] tuple/u,
  );
});

test("executes valid command group tuples cleanly", async () => {
  const { runStage } = createRunner(REPO_ROOT);
  const ok = await runStage("ok", [[[process.execPath, ["-e", "process.exit(0)"]]]]);
  assert.equal(ok, true);
});
