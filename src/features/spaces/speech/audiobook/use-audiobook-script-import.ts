import { readonly, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useSpeechJob } from "../shared/use-speech-job";
import type { ImportedAudiobookScript } from "./audiobook-script";
import { readNodeAudiobookScript } from "./audiobook-script-import";

export function useAudiobookScriptImport(node: MaybeRefOrGetter<SpaceCanvasNode>) {
  const { t } = useI18n();
  const script = shallowRef<ImportedAudiobookScript>();
  const job = useSpeechJob("Audiobook script import", () => {
    script.value = undefined;
  });

  async function importScript(): Promise<ImportedAudiobookScript | undefined> {
    return job.run(async (id, isCurrent) => {
      const imported = await readNodeAudiobookScript(
        toValue(node),
        t("spaces.speech.project.defaultRole"),
        id,
      );
      if (!isCurrent()) return undefined;
      script.value = imported;
      return imported;
    });
  }

  watch(
    [
      () => toValue(node).id,
      () => toValue(node).data.sourceRevision,
      () => toValue(node).data.knowledgeRevision,
    ],
    job.reset,
    { flush: "sync" },
  );
  return {
    cancel: job.cancel,
    error: job.error,
    importing: job.busy,
    importScript,
    script: readonly(script),
  };
}
