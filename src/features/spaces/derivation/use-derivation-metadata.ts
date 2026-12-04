import { useQueries } from "@tanstack/vue-query";
import { computed, type Ref } from "vue";

import type { DerivationFailure } from "../../../shared/contracts/generated/spaces/DerivationFailure";
import type { GeneratedVideoMetadata } from "../../../shared/contracts/generated/spaces/GeneratedVideoMetadata";
import type { VisualizationMetadata } from "../../../shared/contracts/generated/spaces/VisualizationMetadata";
import {
  loadGroundedDocumentMetadata,
  type GroundedDocumentMetadata,
} from "../model/knowledge/derivation-metadata";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { loadDerivationFailure } from "./derivation-failure";
import { loadVisualizationMetadata } from "./image/metadata";
import { loadGeneratedVideoMetadata } from "./video/metadata";

type DerivationMetadata =
  | { kind: "image"; value: VisualizationMetadata | null }
  | { kind: "markdown"; value: GroundedDocumentMetadata | null }
  | { kind: "video"; value: GeneratedVideoMetadata | null };

type DerivationQuery = {
  enabled: boolean;
  queryFn: () => Promise<DerivationMetadata | null>;
  queryKey: (string | undefined)[];
};

type FailureQuery = {
  enabled: boolean;
  queryFn: () => Promise<DerivationFailure | null>;
  queryKey: (string | undefined)[];
};

const METADATA_KINDS = new Set<string>(["markdown", "file", "image", "video"]);

export function useDerivationMetadata(node: Ref<SpaceCanvasNode | undefined>) {
  const metadataState = useQueries({
    queries: computed((): [DerivationQuery, FailureQuery] => derivationQueries(node.value)),
    combine: ([metadata, failure]) => {
      const loaded = metadata?.data;
      return {
        documentMetadata: loaded?.kind === "markdown" ? loaded.value : null,
        imageMetadata: loaded?.kind === "image" ? loaded.value : null,
        videoMetadata: loaded?.kind === "video" ? loaded.value : null,
        failure: failure?.data ?? null,
      };
    },
  });

  return {
    documentMetadata: computed(() => metadataState.value.documentMetadata),
    imageMetadata: computed(() => metadataState.value.imageMetadata),
    videoMetadata: computed(() => metadataState.value.videoMetadata),
    failure: computed(() => metadataState.value.failure),
  };
}

/** Derivation state and Markdown revision join the key so completions, failures, and in-place updates refetch cleanly. */
function derivationQueries(node: SpaceCanvasNode | undefined): [DerivationQuery, FailureQuery] {
  const id = node?.id;
  const scope = node
    ? [
        node.data.kind,
        processingState(node),
        derivationState(node),
        node.data.kind === "markdown"
          ? node.data.knowledgeRevision
          : node.data.kind === "file"
            ? node.data.sourceRevision
            : undefined,
      ]
    : ["none", undefined, undefined, undefined];
  return [
    {
      queryKey: ["spaces", id, "derivation-metadata", ...scope],
      queryFn: async () => (node ? loadMetadata(node) : null),
      enabled: node !== undefined && METADATA_KINDS.has(node.data.kind),
    },
    {
      queryKey: ["spaces", id, "derivation-failure", ...scope],
      queryFn: async () => (node ? loadDerivationFailure(node.id) : null),
      enabled: node !== undefined && isFailedDerivation(node),
    },
  ];
}

function processingState(node: SpaceCanvasNode) {
  return "processingState" in node.data ? node.data.processingState : undefined;
}

function derivationState(node: SpaceCanvasNode) {
  return node.data.kind === "markdown" ? node.data.derivationState : undefined;
}

function isFailedDerivation(node: SpaceCanvasNode) {
  return processingState(node) === "failed" || derivationState(node) === "failed";
}

async function loadMetadata(node: SpaceCanvasNode): Promise<DerivationMetadata> {
  if (node.data.kind === "markdown" || node.data.kind === "file")
    return { kind: "markdown", value: await loadGroundedDocumentMetadata(node.id) };
  if (node.data.kind === "image") return { kind: "image", value: await loadVisualizationMetadata(node.id) };
  return { kind: "video", value: await loadGeneratedVideoMetadata(node.id) };
}
