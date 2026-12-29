import { computed, reactive, ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { getPlatformSpec } from "./destinations/catalog";
import type { XAccountTier, XComposeOptions, XPostFormat } from "./destinations/destination-spec";
import { validatePlatformDraft } from "./destinations/validation";
import { switchXDraftPostFormat } from "./draft-generation-apply";
import {
  compileDraftAssets,
  mergeStagedLocalMediaIntoDraft,
  removeAssetFromDraft,
  reorderDraftAssetOrder,
} from "./draft-media";
import { buildDispatchPayload, buildValidationPayload } from "./draft-payload";
import {
  createInitialPlatformDraft,
  syncDraftContentFromSources,
  type PlatformDraftState,
} from "./draft-state";
import type { RichArticleCalloutLabels } from "./formatting/themes";
import { stageSelectedLocalMedia, type MediaPickKind } from "./media-staging";
import { readPreferredXAccountTier, writePreferredXAccountTier } from "./publish-preferences";
import { usePublishDispatch } from "./use-publish-dispatch";
import { usePublishGeneration } from "./use-publish-generation";
import { usePublishSources } from "./use-publish-sources";

export function usePublishWorkbench(options: {
  spaceId: () => string;
  locale: () => string;
  citationsHeading: () => string;
  calloutLabels?: () => RichArticleCalloutLabels;
  emptySourceMessage: () => string;
}) {
  const selectedPlatforms = ref<SocialPlatformId[]>(["x"]);
  const activePlatform = ref<SocialPlatformId>("x");
  const pickingMedia = ref(false);

  const sourceState = usePublishSources({
    spaceId: options.spaceId,
    onReset: () => {
      for (const key of Object.keys(drafts) as SocialPlatformId[]) {
        generationPublic.cancelGeneration(key);
        delete drafts[key];
      }
      for (const id of selectedPlatforms.value) drafts[id] = createDraft(id);
      ensureDraft(activePlatform.value);
    },
    onChanged: () => refreshUntouchedDrafts(),
  });

  const createDraft = (platformId: SocialPlatformId) =>
    createInitialPlatformDraft(
      platformId,
      sourceState.sources.value,
      sourceState.diagramAssets.value,
      platformId === "x" ? { xAccountTier: readPreferredXAccountTier() } : undefined,
    );

  const drafts = reactive<Partial<Record<SocialPlatformId, PlatformDraftState>>>({
    x: createDraft("x"),
  });

  const ensureDraft = (platformId: SocialPlatformId): PlatformDraftState =>
    (drafts[platformId] ??= createDraft(platformId));
  const readDraft = (platformId: SocialPlatformId): PlatformDraftState =>
    drafts[platformId] ?? createDraft(platformId);

  function refreshUntouchedDrafts() {
    const platformIds = new Set<SocialPlatformId>([
      ...selectedPlatforms.value,
      ...(Object.keys(drafts) as SocialPlatformId[]),
    ]);
    for (const id of platformIds) {
      const existing = drafts[id];
      if (!existing) drafts[id] = createDraft(id);
      else if (!existing.bodyEdited && !existing.generating)
        syncDraftContentFromSources(existing, sourceState.sources.value, sourceState.diagramAssets.value);
    }
  }

  const { generateForPlatforms, ...generationPublic } = usePublishGeneration({
    initialLocale: options.locale(),
    sources: sourceState.sources,
    ensureDraft,
    emptySourceMessage: options.emptySourceMessage,
  });

  const dispatch = usePublishDispatch({
    spaceId: options.spaceId,
    sources: sourceState.sources,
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
  const activeAssets = computed(() => compileDraftAssets(activeDraft.value, sourceState.sources.value));
  const activePayload = computed(() =>
    buildDispatchPayload(activeDraft.value, sourceState.sources.value, {
      ...payloadOptions(),
      precompiledAssets: activeAssets.value,
    }),
  );
  const activeXOptions = computed<XComposeOptions>(() => ({
    tier: activeDraft.value.xAccountTier,
    format: activeDraft.value.xPostFormat,
  }));
  const canScheduleActive = computed(() => {
    const constraint = getPlatformSpec(activePlatform.value).scheduleConstraint;
    return Boolean(constraint && !(constraint.singlePostOnly && activePayload.value.threadItems.length > 1));
  });

  const validateDraft = (draft: PlatformDraftState, opts = payloadOptions()) => {
    const assets = compileDraftAssets(draft, sourceState.sources.value);
    return validatePlatformDraft(
      draft.platformId,
      buildValidationPayload(draft, sourceState.sources.value, { ...opts, precompiledAssets: assets }),
      assets,
      { tier: draft.xAccountTier, format: draft.xPostFormat },
    );
  };
  const issuesByPlatform = computed(() => {
    const map: Partial<Record<SocialPlatformId, ReturnType<typeof validatePlatformDraft>>> = {};
    const opts = payloadOptions();
    for (const id of selectedPlatforms.value) map[id] = validateDraft(readDraft(id), opts);
    return map;
  });
  const activeIssues = computed(
    () => issuesByPlatform.value[activePlatform.value] ?? validateDraft(activeDraft.value),
  );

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
      const constraint = getPlatformSpec(id).scheduleConstraint;
      if (!constraint) continue;
      const draft = ensureDraft(id);
      if (
        epochMs !== null &&
        constraint.singlePostOnly &&
        draft.xPostFormat === "thread" &&
        draft.threadItems.length > 1
      ) {
        continue;
      }
      Object.assign(draft, { scheduledAt: epochMs, userEdited: true });
    }
  }

  async function pickLocalMediaFiles(kind: MediaPickKind = "all"): Promise<string[]> {
    if (pickingMedia.value) return [];
    const targetPlatform = activePlatform.value;
    const epoch = sourceState.getEpoch();
    pickingMedia.value = true;
    try {
      const { staged, errors } = await stageSelectedLocalMedia(kind);
      if (epoch !== sourceState.getEpoch()) return [];
      if (staged.length > 0) {
        mergeStagedLocalMediaIntoDraft(ensureDraft(targetPlatform), sourceState.sources.value, staged);
      }
      return errors;
    } catch (caught) {
      return [getErrorMessage(caught)];
    } finally {
      pickingMedia.value = false;
    }
  }

  return {
    ...generationPublic,
    sources: sourceState.sources,
    loadingSources: sourceState.loadingSources,
    sourceError: sourceState.sourceError,
    selectedPlatforms,
    activePlatform,
    activeDraft,
    activePayload,
    activeAssets,
    activeXOptions,
    canScheduleActive,
    activeIssues,
    issuesByPlatform,
    pickingMedia,
    dispatch,
    ensureDraft,
    refreshUntouchedDrafts,
    initializeForNodes: (nodeIds: readonly string[]) =>
      sourceState.initializeForNodes(nodeIds, async () => {
        await dispatch.startListeners();
        void dispatch.refreshHistory().catch(() => undefined);
      }),
    addSourceNodes: sourceState.addSourceNodes,
    removeSourceNode: sourceState.removeSourceNode,
    reorderSources: sourceState.reorderSources,
    togglePlatform,
    selectActivePlatform,
    setXAccountTier: (tier: XAccountTier) => {
      writePreferredXAccountTier(tier);
      ensureDraft("x").xAccountTier = tier;
    },
    setXPostFormat: (format: XPostFormat) => switchXDraftPostFormat(ensureDraft("x"), format),
    applyScheduleToSupportedPlatforms,
    setActiveSchedule: (epochMs: number | null) =>
      Object.assign(ensureDraft(activePlatform.value), { scheduledAt: epochMs, userEdited: true }),
    pickLocalMediaFiles,
    dispatchPlatform: (platformId: SocialPlatformId) => dispatch.dispatchDrafts([ensureDraft(platformId)]),
    removeDraftAsset: (assetId: string) => removeAssetFromDraft(ensureDraft(activePlatform.value), assetId),
    reorderDraftAssets: (fromId: string, toId: string) =>
      reorderDraftAssetOrder(ensureDraft(activePlatform.value), sourceState.sources.value, fromId, toId),
    generateForAllSelected: () => generateForPlatforms(selectedPlatforms.value),
  };
}
