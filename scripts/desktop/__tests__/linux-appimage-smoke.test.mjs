import assert from "node:assert/strict";
import test from "node:test";

import { findKnovumWindow } from "../linux-appimage-smoke.mjs";

test("findKnovumWindow prefers a visible class match", () => {
  const calls = [];
  const windowId = findKnovumWindow((args) => {
    calls.push(args);
    return args.includes("--class") ? "0x123\n0x456\n" : "";
  });
  assert.equal(windowId, "0x123");
  assert.deepEqual(calls, [["search", "--onlyvisible", "--class", "knovum"]]);
});

test("findKnovumWindow falls back to the exact window title", () => {
  const calls = [];
  const windowId = findKnovumWindow((args) => {
    calls.push(args);
    return args.includes("--name") ? "0x789\n" : "";
  });
  assert.equal(windowId, "0x789");
  assert.deepEqual(calls, [
    ["search", "--onlyvisible", "--class", "knovum"],
    ["search", "--onlyvisible", "--name", "^Knovum$"],
  ]);
});
