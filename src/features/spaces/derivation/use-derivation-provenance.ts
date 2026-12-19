import { useQueries } from "@tanstack/vue-query";
import { computed, type Ref } from "vue";

import type { DerivationFailure } from "../../../shared/contracts/generated/spaces/DerivationFailure";
import type { GeneratedVideoProvenance } from "../../../shared/contracts/generated/spaces/GeneratedVideoProvenance";
import type { VisualizationProvenance } from "../../../shared/contracts/generated/spaces/VisualizationProvenance";
import {
  loadGeneratedVideoProvenance,
  loadGroundedDocumentProvenance,
  loadVisualizationProvenance,
} from "../actions/derivation-provenance";
import type { GroundedDocumentProvenance } from "../model/knowledge/derivation-provenance";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { loadDerivationFailure } from "./derivation-failure";

type DerivationProvenance =
  | { kind: "image"; value: VisualizationProvenance | null }
  | { kind: "markdown"; value: GroundedDocumentProvenance | null }
  | { kind: "video"; value: GeneratedVideoProvenance | null };

type DerivationQuery = {
  enabled: boolean;
  queryFn: () => Promise<DerivationProvenance | null>;
  queryKey: (string | undefined)[];
};

type FailureQuery = {
  enabled: boolean;
  queryFn: () => Promise<DerivationFailure | null>;
  queryKey: (string | undefined)[];
};

const PROVENANCE_KINDS = new Set<string>(["markdown", "file", "image", "video"]);

export function useDerivationProvenance(node: Ref<SpaceCanvasNode | undefined>) {
  const provenanceState = useQueries({
    queries: computed((): [DerivationQuery, FailureQuery] => derivationQueries(node.value)),
    combine: ([provenance, failure]) => {
      const loaded = provenance?.data;
      return {
        documentProvenance: loaded?.kind === "markdown" ? loaded.value : null,
        imageProvenance: loaded?.kind === "image" ? loaded.value : null,
        videoProvenance: loaded?.kind === "video" ? loaded.value : null,
        failure: failure?.data ?? null,
      };
    },
  });

  return {
    documentProvenance: computed(() => provenanceState.value.documentProvenance),
    imageProvenance: computed(() => provenanceState.value.imageProvenance),
    videoProvenance: computed(() => provenanceState.value.videoProvenance),
    failure: computed(() => provenanceState.value.failure),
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
      queryKey: ["spaces", id, "derivation-provenance", ...scope],
      queryFn: async () => (node ? loadProvenance(node) : null),
      enabled: node !== undefined && PROVENANCE_KINDS.has(node.data.kind),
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

async function loadProvenance(node: SpaceCanvasNode): Promise<DerivationProvenance> {
  if (node.data.kind === "markdown" || node.data.kind === "file")
    return { kind: "markdown", value: await loadGroundedDocumentProvenance(node.id) };
  if (node.data.kind === "image") return { kind: "image", value: await loadVisualizationProvenance(node.id) };
  return { kind: "video", value: await loadGeneratedVideoProvenance(node.id) };
}
