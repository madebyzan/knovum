import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useClipboardCopy } from "../../../../foundation/desktop/use-clipboard-copy";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import { safeExportFileName } from "../../assets/export/naming";
import { saveSpaceTextFile } from "../../assets/export/text";
import type { SpeakerBadge } from "../../model/media/speaker-display";
import type { SpaceTranscriptSegment } from "../../model/media/transcript";
import { formatTranscriptPlainText, formatTranscriptSrt } from "../../model/media/transcript-export";

export function useTranscriptExport(
  title: () => string,
  segments: ComputedRef<readonly SpaceTranscriptSegment[]>,
  speakers: ComputedRef<ReadonlyMap<string, SpeakerBadge>>,
) {
  const { t } = useI18n();
  const { copy } = useClipboardCopy();

  async function copyTranscript() {
    const copied = await copy(formatTranscriptPlainText(segments.value, speakers.value));
    if (copied) toast.success(t("spaces.transcript.text.copied"));
  }

  async function exportTranscript(format: "txt" | "srt") {
    const baseName = safeExportFileName(title()) || "transcript";
    const text =
      format === "srt"
        ? formatTranscriptSrt(segments.value, speakers.value)
        : formatTranscriptPlainText(segments.value, speakers.value);
    try {
      await saveSpaceTextFile({
        defaultPath: `${baseName}.${format}`,
        filters: [{ name: format.toUpperCase(), extensions: [format] }],
        text,
      });
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  const exportItems = computed(() => [
    { id: "txt", label: t("spaces.transcript.text.exportTxt"), onSelect: () => void exportTranscript("txt") },
    { id: "srt", label: t("spaces.transcript.text.exportSrt"), onSelect: () => void exportTranscript("srt") },
  ]);

  return { copyTranscript, exportItems };
}
