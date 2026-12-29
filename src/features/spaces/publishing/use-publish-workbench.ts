import { computed, reactive, ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "./destinations/catalog";
import { validatePlatformDraft } from "./destinations/validation";
import { stageMermaidDiagramsForSources } from "./diagram-staging";
import { buildDispatchPayload, buildValidationPayload } from "./draft-payload";
import {
  compileDraftAssets,
  createInitialPlatformDraft,
  mergeStagedLocalMediaIntoDraft,
  removeAssetFromDraft,
  reorderDraftAssetOrder,
  syncDraftContentFromSources,
  type PlatformDraftState,
} from "./draft-state";
import { compilePlatformPlainText } from "./formatting/platform-content";
import type { RichArticleCalloutLabels } from "./formatting/themes";
import { splitIntoThreadSegments } from "./formatting/thread-splitter";
import { stageSelectedLocalMedia, type MediaPickKind } from "./media-staging";
import { collectPublishSources } from "./publish-ipc";
import { createSourceInclusion, type SourceInclusionState } from "./source-inclusion";
import { usePublishDispatch } from "./use-publish-dispatch";
import { usePublishGeneration } from "./use-publish-generation";

export function usePublishWorkbench(options: {
  spaceId: () => string;
  locale: () => string;
  citationsHeading: () => string;
  calloutLabels?: () => RichArticleCalloutLabels;
  emptySourceMessage: () => string;
}) {
  const sources = ref<SourceInclusionState[]>([]);
  const loadingSources = ref(false);
  const sourceError = ref<string | null>(null);
  const selectedPlatforms = ref<SocialPlatformId[]>(["wechat_official"]);
  const activePlatform = ref<SocialPlatformId>("wechat_official");
  const drafts = reactive<Partial<Record<SocialPlatformId, PlatformDraftState>>>({
    wechat_official: createInitialPlatformDraft("wechat_official", []),
  });
  const pickingMedia = ref(false);
  const diagramAssets = ref<Map<string, StagedPublishAsset>>(new Map());
  let hydrationEpoch = 0;
  let sourceEpoch = 0;

  const ensureDraft = (platformId: SocialPlatformId): PlatformDraftState =>
    (drafts[platformId] ??= createInitialPlatformDraft(platformId, sources.value, diagramAssets.value));

  const readDraft = (platformId: SocialPlatformId): PlatformDraftState =>
    drafts[platformId] ?? createInitialPlatformDraft(platformId, sources.value, diagramAssets.value);

  function refreshUntouchedDrafts() {
    const platformIds = new Set<SocialPlatformId>([
      ...selectedPlatforms.value,
      ...(Object.keys(drafts) as SocialPlatformId[]),
    ]);
    for (const id of platformIds) {
      const existing = drafts[id];
      if (!existing) drafts[id] = createInitialPlatformDraft(id, sources.value, diagramAssets.value);
      else if (!existing.bodyEdited && !existing.generating)
        syncDraftContentFromSources(existing, sources.value, diagramAssets.value);
    }
  }

  async function hydrateDiagramAssets() {
    const epoch = ++hydrationEpoch;
    const staged = await stageMermaidDiagramsForSources(sources.value);
    if (epoch !== hydrationEpoch) return;
    diagramAssets.value = staged;
    if (staged.size > 0) refreshUntouchedDrafts();
  }

  const { generateForPlatforms, ...generationPublic } = usePublishGeneration({
    initialLocale: options.locale(),
    sources,
    ensureDraft,
    emptySourceMessage: options.emptySourceMessage,
  });

  const dispatch = usePublishDispatch({
    spaceId: options.spaceId,
    sources,
    includeCitations: generationPublic.includeCitations,
    citationsHeading: options.citationsHeading,
    ...(options.calloutLabels ? { calloutLabels: options.calloutLabels } : {}),
  });

  const payloadOptions = () => ({
    includeCitations: generationPublic.includeCitations.value,
    citationsHeading: options.citationsHeading(),
    calloutLabels: options.calloutLabels?.(),
  });

  const activeDraft = computed(() => readDraft(activePlatform.value));
  const activePayload = computed(() =>
    buildDispatchPayload(activeDraft.value, sources.value, payloadOptions()),
  );
  const activeAssets = computed(() => compileDraftAssets(activeDraft.value, sources.value));
  const issuesByPlatform = computed(() => {
    const map: Partial<Record<SocialPlatformId, ReturnType<typeof validatePlatformDraft>>> = {};
    const opts = payloadOptions();
    for (const id of selectedPlatforms.value) {
      const d = readDraft(id);
      map[id] = validatePlatformDraft(
        id,
        buildValidationPayload(d, sources.value, opts),
        compileDraftAssets(d, sources.value),
      );
    }
    return map;
  });
  const activeIssues = computed(
    () =>
      issuesByPlatform.value[activePlatform.value] ??
      validatePlatformDraft(
        activePlatform.value,
        buildValidationPayload(activeDraft.value, sources.value, payloadOptions()),
        activeAssets.value,
      ),
  );

  async function initializeForNodes(nodeIds: readonly string[]) {
    const spaceId = options.spaceId();
    if (!spaceId || nodeIds.length === 0) return;
    const epoch = ++sourceEpoch;
    loadingSources.value = true;
    sourceError.value = null;
    try {
      const collected = await collectPublishSources({ spaceId, nodeIds: [...nodeIds] });
      if (epoch !== sourceEpoch) return;
      sources.value = collected.map(createSourceInclusion);
      hydrationEpoch += 1;
      diagramAssets.value = new Map();
      for (const key of Object.keys(drafts) as SocialPlatformId[]) {
        generationPublic.cancelGeneration(key);
        delete drafts[key];
      }
      for (const id of selectedPlatforms.value)
        drafts[id] = createInitialPlatformDraft(id, sources.value, diagramAssets.value);
      ensureDraft(activePlatform.value);
      void hydrateDiagramAssets();
      await dispatch.startListeners();
      void dispatch.refreshHistory().catch(() => undefined);
    } catch (caught) {
      if (epoch === sourceEpoch) sourceError.value = getErrorMessage(caught);
    } finally {
      if (epoch === sourceEpoch) loadingSources.value = false;
    }
  }

  async function addSourceNodes(extraNodeIds: readonly string[]) {
    const existing = new Set(sources.value.map((s) => s.node.nodeId));
    const toFetch = extraNodeIds.filter((id) => !existing.has(id));
    if (toFetch.length === 0) return;
    const epoch = sourceEpoch;
    const collected = await collectPublishSources({ spaceId: options.spaceId(), nodeIds: toFetch });
    if (epoch !== sourceEpoch) return;
    const currentIds = new Set(sources.value.map((s) => s.node.nodeId));
    const fresh = collected.filter((node) => !currentIds.has(node.nodeId));
    if (fresh.length === 0) return;
    sources.value = [...sources.value, ...fresh.map(createSourceInclusion)];
    refreshUntouchedDrafts();
    void hydrateDiagramAssets();
  }

  function removeSourceNode(nodeId: string) {
    if (sources.value.length <= 1) return;
    sources.value = sources.value.filter((item) => item.node.nodeId !== nodeId);
    refreshUntouchedDrafts();
  }

  function reorderSources(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    const list = [...sources.value];
    const [moved] = list.splice(fromIndex, 1);
    if (!moved) return;
    list.splice(toIndex, 0, moved);
    sources.value = list;
    refreshUntouchedDrafts();
  }

  function selectActivePlatform(platformId: SocialPlatformId) {
    if (!selectedPlatforms.value.includes(platformId))
      selectedPlatforms.value = [...selectedPlatforms.value, platformId];
    ensureDraft(platformId);
    activePlatform.value = platformId;
  }

  function togglePlatform(platformId: SocialPlatformId) {
    if (!selectedPlatforms.value.includes(platformId)) return selectActivePlatform(platformId);
    if (selectedPlatforms.value.length <= 1) return;
    selectedPlatforms.value = selectedPlatforms.value.filter((id) => id !== platformId);
    if (activePlatform.value === platformId) selectActivePlatform(selectedPlatforms.value[0]!);
  }

  function applyScheduleToSupportedPlatforms(epochMs: number | null) {
    for (const id of selectedPlatforms.value) {
      if (getPlatformSpec(id).scheduleConstraint)
        Object.assign(ensureDraft(id), { scheduledAt: epochMs, userEdited: true });
    }
  }

  function autoSplitActiveThread() {
    const draft = ensureDraft(activePlatform.value);
    const plain = compilePlatformPlainText(draft.bodyMarkdown, getPlatformSpec(draft.platformId));
    draft.threadItems = splitIntoThreadSegments(plain || draft.title);
    draft.userEdited = true;
    draft.bodyEdited = true;
  }

  async function pickLocalMediaFiles(kind: MediaPickKind = "all"): Promise<string[]> {
    if (pickingMedia.value) return [];
    const targetPlatform = activePlatform.value;
    const epoch = sourceEpoch;
    pickingMedia.value = true;
    try {
      const { staged, errors } = await stageSelectedLocalMedia(kind);
      if (epoch !== sourceEpoch) return [];
      if (staged.length > 0) {
        mergeStagedLocalMediaIntoDraft(ensureDraft(targetPlatform), sources.value, staged);
      }
      return errors;
    } catch (caught) {
      return [getErrorMessage(caught)];
    } finally {
      pickingMedia.value = false;
    }
  }

  async function dispatchPlatform(platformId: SocialPlatformId) {
    return dispatch.dispatchDrafts([ensureDraft(platformId)]);
  }

  return {
    ...generationPublic,
    sources,
    loadingSources,
    sourceError,
    selectedPlatforms,
    activePlatform,
    activeDraft,
    activePayload,
    activeAssets,
    activeIssues,
    issuesByPlatform,
    pickingMedia,
    dispatch,
    ensureDraft,
    refreshUntouchedDrafts,
    initializeForNodes,
    addSourceNodes,
    removeSourceNode,
    reorderSources,
    togglePlatform,
    selectActivePlatform,
    autoSplitActiveThread,
    applyScheduleToSupportedPlatforms,
    setActiveSchedule: (epochMs: number | null) =>
      Object.assign(ensureDraft(activePlatform.value), { scheduledAt: epochMs, userEdited: true }),
    pickLocalMediaFiles,
    dispatchPlatform,
    removeDraftAsset: (assetId: string) => removeAssetFromDraft(ensureDraft(activePlatform.value), assetId),
    reorderDraftAssets: (fromId: string, toId: string) =>
      reorderDraftAssetOrder(ensureDraft(activePlatform.value), sources.value, fromId, toId),
    generateForAllSelected: () => generateForPlatforms(selectedPlatforms.value),
  };
}
