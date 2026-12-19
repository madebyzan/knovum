import { queryClient } from "../query/query-client";
import { localModelsQueryOptions } from "../runtime/use-local-models-query";
import {
  aiSourcesOf,
  canStartWith,
  externalAgentPresence,
  resolveAiReadiness,
  type AiReadinessSources,
  type AiRequirement,
} from "./ai-readiness";
import { announceAiReadiness, describeAiReadiness } from "./ai-readiness-prompt";
import { openAiSettings } from "./ai-settings-navigation";
import { useAiSettingsStore } from "./ai-settings-store";
import { agentDescriptorsQueryOptions, agentInstallationsQueryOptions } from "./use-execution-catalog-query";

/**
 * Decides, at the moment a feature starts, whether it may run, and tells the person why not or what
 * running costs first.
 */
export async function admitAiRequirements(requirements: readonly AiRequirement[]): Promise<boolean> {
  const readiness = await readAiReadiness(requirements);
  announceAiReadiness(readiness);
  return canStartWith(readiness);
}

/**
 * Opens the Settings pane that completes a requirement work is waiting on. A requirement whose
 * route is assigned yet still reported unconfigured waits on its provider connection — the endpoint
 * or credential — which only the providers pane completes.
 */
export async function openAiRequirementSettings(requirement: AiRequirement) {
  const readiness = await readAiReadiness([requirement]);
  await openAiSettings(describeAiReadiness(readiness, "before")?.action?.pane ?? "aiProviders");
}

/**
 * Reads current state rather than a cached projection, because a download, an installation or a
 * Settings change may have happened since the control was drawn.
 */
async function readAiReadiness(requirements: readonly AiRequirement[]) {
  const reads = aiSourcesOf(requirements, undefined);
  const [settings, models] = await Promise.all([
    reads.has("settings") ? loadSettings() : unread<AiReadinessSources["settings"]>(),
    reads.has("models") ? loadModels() : unread<AiReadinessSources["models"]>(),
  ]);
  // Which executor a route resolves to is only known once the settings are.
  const needsAgents = aiSourcesOf(requirements, settings.value).has("agents");
  const hadCachedAgents =
    needsAgents && queryClient.getQueryData(agentInstallationsQueryOptions.queryKey) !== undefined;
  let agents = needsAgents ? await loadAgents("cached") : await unread<AiReadinessSources["agents"]>();
  const resolve = (currentAgents: SourceRead<AiReadinessSources["agents"]>) =>
    resolveAiReadiness(requirements, {
      settings: settings.value,
      settingsFailed: settings.failed,
      models: models.value,
      modelsFailed: models.failed,
      agents: currentAgents.value,
      agentsFailed: currentAgents.failed,
    });
  let readiness = resolve(agents);
  // Reuse the 30s cached desktop-agent probe when ready, but re-probe once on a cached miss so a
  // newly installed CLI works immediately on the next click.
  if (hadCachedAgents && !agents.failed && !canStartWith(readiness)) {
    agents = await loadAgents("fresh");
    readiness = resolve(agents);
  }
  return readiness;
}

interface SourceRead<T> {
  value: T | undefined;
  failed: boolean;
}

async function loadSettings(): Promise<SourceRead<AiReadinessSources["settings"]>> {
  const store = useAiSettingsStore();
  await store.ensureLoaded();
  return store.loadError ? { value: undefined, failed: true } : { value: store.settings, failed: false };
}

function loadModels(): Promise<SourceRead<AiReadinessSources["models"]>> {
  return fresh(() => queryClient.fetchQuery({ ...localModelsQueryOptions, staleTime: 0, retry: false }));
}

function loadAgents(freshness: "cached" | "fresh"): Promise<SourceRead<AiReadinessSources["agents"]>> {
  return fresh(async () => {
    const [descriptors, installations] = await Promise.all([
      queryClient.fetchQuery(agentDescriptorsQueryOptions),
      queryClient.fetchQuery({
        ...agentInstallationsQueryOptions,
        ...(freshness === "fresh" ? { staleTime: 0 } : {}),
        retry: false,
      }),
    ]);
    return externalAgentPresence(descriptors, installations);
  });
}

/** Admission answers a click, so a source that cannot be read is reported at once, not retried. */
async function fresh<T>(read: () => Promise<T>): Promise<SourceRead<T>> {
  try {
    return { value: await read(), failed: false };
  } catch {
    return { value: undefined, failed: true };
  }
}

function unread<T>(): Promise<SourceRead<T>> {
  return Promise.resolve({ value: undefined, failed: false });
}
