import { computed, type MaybeRefOrGetter, toValue } from "vue";

import type { VideoInputMode } from "../../../../../shared/contracts/generated/ai/VideoInputMode";
import type { CreationSource } from "../../../actions/catalog/creation-source";
import { spaceNodePreviewSource } from "../../../assets/node-preview-source";
import { nodeIcon } from "../../../canvas/host/presentation/node-icon";
import { useNodesAtWork } from "../../../canvas/host/presentation/nodes/use-node-work-task";
import { useSpaceStore } from "../../../session/space-store";
import type { CanvasGenerator } from "../canvas-generator";
import { pinnedReferences, readReference, type ReferenceReading } from "../generator-references";

/** One reference as the composer shows it: what it is, how it looks, and whether it can be read. */
export type ReferenceView = ReferenceReading & {
  nodeId: string;
  title: string;
  icon: ReturnType<typeof nodeIcon>;
  preview: string | undefined;
  /** Whether it is a picture: the frames a video mode names are pictures, and only pictures. */
  picture: boolean;
};

/** A place a video mode names in its selection. */
export type FramePlace = "firstFrame" | "lastFrame";

/** One place in the composer's reference strip: a frame the mode names, or an ordinary reference. */
export interface ReferenceSlot {
  place: FramePlace | undefined;
  /** Absent while a place the mode names is still for the person to fill. */
  reference: ReferenceView | undefined;
}

/** The places each video mode names, in the order its request carries them. */
const FRAME_PLACES: Record<VideoInputMode, readonly FramePlace[]> = {
  "text-to-video": [],
  "image-to-video": ["firstFrame"],
  "first-last-frame": ["firstFrame", "lastFrame"],
  "reference-images": [],
};

/**
 * The composer's reference places: the frames the chosen mode names, filled by the pictures in the
 * order they were added — a named place with no picture in it yet is one still to fill — then every
 * other reference as it stands.
 */
export function referenceSlots(references: readonly ReferenceView[], mode: VideoInputMode): ReferenceSlot[] {
  const pictures = references.filter(({ picture }) => picture);
  const named = FRAME_PLACES[mode].map((place, index) => ({ place, reference: pictures[index] }));
  const framed = new Set(named.flatMap(({ reference }) => (reference ? [reference.nodeId] : [])));
  const rest = references.filter(({ nodeId }) => !framed.has(nodeId));
  return [...named, ...rest.map((reference) => ({ place: undefined, reference }))];
}

/** The generator's references, read against the canvas as it is now. */
export function useReferenceReadings(generator: MaybeRefOrGetter<CanvasGenerator>) {
  const space = useSpaceStore();
  const atWork = useNodesAtWork();
  const nodes = computed(() => new Map(space.nodes.map((node) => [node.id, node])));

  const references = computed<ReferenceView[]>(() =>
    toValue(generator).references.flatMap((nodeId) => {
      const node = nodes.value.get(nodeId);
      if (!node) return [];
      return [
        {
          ...readReference(node, atWork.value.has(nodeId) ? "working" : "idle"),
          nodeId,
          title: node.data.title,
          icon: nodeIcon(node.data.kind),
          preview: spaceNodePreviewSource(node.data),
          picture: node.data.kind === "image",
        },
      ];
    }),
  );
  /** What a Run would be given now; undefined while any reference cannot be read yet. */
  const sources = computed<CreationSource[] | undefined>(() => pinnedReferences(references.value));
  const preparing = computed(() => references.value.some(({ state }) => state === "preparing"));
  const unreadable = computed(() => references.value.some(({ state }) => state === "unreadable"));
  /** How many pictures are attached, which is what a video mode counts. */
  const pictures = computed(() => references.value.filter(({ picture }) => picture).length);

  return { references, sources, preparing, unreadable, pictures };
}
