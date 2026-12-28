import { computed, reactive, ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { getPlatformSpec } from "./destinations/catalog";
import { validatePlatformDraft } from "./destinations/validation";
import {
  buildDispatchPayload,
  compileDraftAssets,
  createInitialPlatformDraft,
  type PlatformDraftState,
} from "./draft-state";
import type { RichArticleCalloutLabels } from "./formatting/themes";
import { splitIntoThreadSegments } from "./formatting/thread-splitter";
import { ensureDraftCardSlides, stageDraftCardSlides, stageSelectedLocalMedia } from "./media-staging";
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
  const stagingCards = ref(false);
  const pickingMedia = ref(false);

  const ensureDraft = (platformId: SocialPlatformId): PlatformDraftState =>
    (drafts[platformId] ??= createInitialPlatformDraft(platformId, sources.value));

  const readDraft = (platformId: SocialPlatformId): PlatformDraftState =>
    drafts[platformId] ?? createInitialPlatformDraft(platformId, sources.value);

  function refreshUntouchedDrafts() {
    for (const id of selectedPlatforms.value) {
      if (!drafts[id]?.userEdited) drafts[id] = createInitialPlatformDraft(id, sources.value);
    }
  }

  const generation = usePublishGeneration({
    initialLocale: options.locale(),
    sources,
    ensureDraft,
    emptySourceMessage: options.emptySourceMessage,
  });

  const dispatch = usePublishDispatch({
    spaceId: options.spaceId,
    sources,
    includeCitations: generation.includeCitations,
    citationsHeading: options.citationsHeading,
    ...(options.calloutLabels ? { calloutLabels: options.calloutLabels } : {}),
  });

  const buildPayloadFor = (draft: PlatformDraftState) =>
    buildDispatchPayload(draft, sources.value, {
      includeCitations: generation.includeCitations.value,
      citationsHeading: options.citationsHeading(),
      calloutLabels: options.calloutLabels?.(),
    });

  const activeDraft = computed(() => readDraft(activePlatform.value));
  const activePayload = computed(() => buildPayloadFor(activeDraft.value));
  const activeAssets = computed(() => compileDraftAssets(activeDraft.value, sources.value));
  const activeIssues = computed(() =>
    validatePlatformDraft(activePlatform.value, activePayload.value, activeAssets.value),
  );
  const issuesByPlatform = computed(() => {
    const map: Partial<Record<SocialPlatformId, ReturnType<typeof validatePlatformDraft>>> = {};
    for (const id of selectedPlatforms.value) {
      const d = readDraft(id);
      map[id] = validatePlatformDraft(id, buildPayloadFor(d), compileDraftAssets(d, sources.value));
    }
    return map;
  });

  async function initializeForNodes(nodeIds: readonly string[]) {
    const spaceId = options.spaceId();
    if (!spaceId || nodeIds.length === 0) return;
    loadingSources.value = true;
    sourceError.value = null;
    try {
      const collected = await collectPublishSources({ spaceId, nodeIds: [...nodeIds] });
      sources.value = collected.map(createSourceInclusion);
      for (const key of Object.keys(drafts) as SocialPlatformId[]) delete drafts[key];
      for (const id of selectedPlatforms.value) drafts[id] = createInitialPlatformDraft(id, sources.value);
      ensureDraft(activePlatform.value);
      await dispatch.startListeners();
      void dispatch.refreshHistory().catch(() => undefined);
    } catch (caught) {
      sourceError.value = getErrorMessage(caught);
    } finally {
      loadingSources.value = false;
    }
  }

  async function addSourceNodes(extraNodeIds: readonly string[]) {
    const existing = new Set(sources.value.map((s) => s.node.nodeId));
    const toFetch = extraNodeIds.filter((id) => !existing.has(id));
    if (toFetch.length === 0) return;
    const collected = await collectPublishSources({ spaceId: options.spaceId(), nodeIds: toFetch });
    sources.value = [...sources.value, ...collected.map(createSourceInclusion)];
    refreshUntouchedDrafts();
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

  function togglePlatform(platformId: SocialPlatformId) {
    if (selectedPlatforms.value.includes(platformId)) {
      if (selectedPlatforms.value.length <= 1) return;
      selectedPlatforms.value = selectedPlatforms.value.filter((id) => id !== platformId);
      if (activePlatform.value === platformId) {
        activePlatform.value = selectedPlatforms.value[0]!;
        ensureDraft(activePlatform.value);
      }
      return;
    }
    selectedPlatforms.value = [...selectedPlatforms.value, platformId];
    ensureDraft(platformId);
    activePlatform.value = platformId;
  }

  function selectActivePlatform(platformId: SocialPlatformId) {
    if (!selectedPlatforms.value.includes(platformId)) {
      selectedPlatforms.value = [...selectedPlatforms.value, platformId];
    }
    ensureDraft(platformId);
    activePlatform.value = platformId;
  }

  function setActiveSchedule(epochMs: number | null) {
    const draft = ensureDraft(activePlatform.value);
    draft.scheduledAt = epochMs;
    draft.userEdited = true;
  }

  function applyScheduleToSupportedPlatforms(epochMs: number | null) {
    for (const id of selectedPlatforms.value) {
      if (!getPlatformSpec(id).scheduleConstraint) continue;
      const d = ensureDraft(id);
      d.scheduledAt = epochMs;
      d.userEdited = true;
    }
  }

  function autoSplitActiveThread() {
    const draft = ensureDraft(activePlatform.value);
    draft.threadItems = splitIntoThreadSegments(draft.bodyMarkdown || draft.title);
    draft.userEdited = true;
  }

  async function pickLocalMediaFiles() {
    pickingMedia.value = true;
    try {
      const staged = await stageSelectedLocalMedia();
      if (staged.length === 0) return;
      const draft = ensureDraft(activePlatform.value);
      draft.extraMediaAssets.push(...staged);
      draft.userEdited = true;
    } finally {
      pickingMedia.value = false;
    }
  }

  function removeDraftAsset(assetId: string) {
    const draft = ensureDraft(activePlatform.value);
    draft.extraMediaAssets = draft.extraMediaAssets.filter((a) => a.assetId !== assetId);
    draft.stagedCardAssets = draft.stagedCardAssets.filter((a) => a.assetId !== assetId);
    if (!draft.excludedAssetIds.includes(assetId)) draft.excludedAssetIds.push(assetId);
    draft.userEdited = true;
  }

  async function stageVisualCards(platformId: SocialPlatformId) {
    const draft = ensureDraft(platformId);
    if (draft.cardSlides.length === 0) return;
    stagingCards.value = true;
    try {
      await stageDraftCardSlides(draft);
    } finally {
      stagingCards.value = false;
    }
  }

  async function dispatchPlatform(platformId: SocialPlatformId) {
    const draft = ensureDraft(platformId);
    if (
      getPlatformSpec(platformId).supportsCards &&
      draft.cardSlides.length > 0 &&
      draft.stagedCardAssets.length === 0
    ) {
      await stageVisualCards(platformId);
    }
    return dispatch.dispatchDrafts([draft]);
  }

  return {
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
    tone: generation.tone,
    length: generation.length,
    audience: generation.audience,
    targetLanguage: generation.targetLanguage,
    includeCitations: generation.includeCitations,
    customInstruction: generation.customInstruction,
    stagingCards,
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
    generateForPlatform: generation.generateForPlatform,
    generateForAllSelected: () => generation.generateForPlatforms(selectedPlatforms.value),
    cancelGeneration: generation.cancelGeneration,
    autoSplitActiveThread,
    setActiveSchedule,
    applyScheduleToSupportedPlatforms,
    pickLocalMediaFiles,
    removeDraftAsset,
    initCardSlidesForActiveDraft: () => ensureDraftCardSlides(ensureDraft(activePlatform.value)),
    stageVisualCards,
    dispatchPlatform,
  };
}
