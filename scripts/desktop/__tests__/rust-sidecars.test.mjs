import assert from "node:assert/strict";
import { test } from "node:test";

import { extractSidecarArtifacts } from "../builders/rust-sidecars.mjs";

test("extractSidecarArtifacts resolves worker binary and native library directories from Cargo JSON", () => {
  const artifacts = extractSidecarArtifacts([
    {
      reason: "compiler-artifact",
      target: { name: "knovum-inference-worker" },
      executable: "/tmp/target/release/knovum-inference-worker",
    },
    {
      reason: "build-script-executed",
      env: [["KNOVUM_INFERENCE_LIBRARIES_DIRECTORY", "/tmp/out/inference/runtime"]],
    },
    {
      reason: "build-script-executed",
      env: [["KNOVUM_MEDIA_LIBRARIES_DIRECTORY", "/tmp/out/media/runtime"]],
    },
  ]);
  assert.deepEqual(artifacts, {
    worker: "/tmp/target/release/knovum-inference-worker",
    inference: "/tmp/out/inference/runtime",
    media: "/tmp/out/media/runtime",
  });
});

test("extractSidecarArtifacts fails when any required artifact is missing", () => {
  assert.throws(
    () =>
      extractSidecarArtifacts([
        {
          reason: "compiler-artifact",
          target: { name: "knovum-inference-worker" },
          executable: "/tmp/worker",
        },
      ]),
    /required desktop dependency artifacts/,
  );
});
