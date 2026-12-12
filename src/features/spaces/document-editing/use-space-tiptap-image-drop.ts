import type { Editor } from "@tiptap/vue-3";
import { clamp } from "es-toolkit";
import { onBeforeUnmount, onMounted, shallowRef, toValue, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { isFileDropInside, listenForFileDrops } from "../../../foundation/desktop/file-drop";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { createAsyncDisposer } from "../../../foundation/lifecycle/async-disposer";
import { insertSpaceTiptapImagePaths } from "../rich-text/tiptap-images";
import { measureTopLevelBlocks, resolveBlockDropSlot } from "./tiptap-block-gutter";

export interface ImageDropIndicator {
  readonly lineTop: number;
  readonly insertPos: number;
}

function resolveBlockInsertPos(editor: Editor, targetIndex: number): number {
  const { doc } = editor.state;
  let pos = 0;
  const clamped = clamp(targetIndex, 0, doc.childCount);
  for (let i = 0; i < clamped; i += 1) pos += doc.child(i).nodeSize;
  return pos;
}

function computeDropIndicator(
  editor: Editor | undefined,
  proseHost: HTMLElement | null,
  clientY: number,
): ImageDropIndicator | null {
  if (!editor || editor.isDestroyed || !proseHost) return null;
  const yInHost = clientY - proseHost.getBoundingClientRect().top;
  const metrics = measureTopLevelBlocks(editor, proseHost);
  const slot = resolveBlockDropSlot(metrics, yInHost);
  if (!slot) return null;
  return { lineTop: slot.lineTop, insertPos: resolveBlockInsertPos(editor, slot.targetIndex) };
}

export function useSpaceTiptapImageDrop(
  editor: MaybeRefOrGetter<Editor | undefined>,
  target: MaybeRefOrGetter<HTMLElement | null>,
  proseHost: MaybeRefOrGetter<HTMLElement | null>,
  visible: MaybeRefOrGetter<boolean>,
) {
  const { t } = useI18n();
  const active = shallowRef(false);
  const dropIndicator = shallowRef<ImageDropIndicator | null>(null);
  const disposer = createAsyncDisposer();

  onMounted(async () => {
    await disposer.attach(
      listenForFileDrops({
        hover: (hovering, position) => {
          const inside = toValue(visible) && hovering && isFileDropInside(toValue(target), position);
          active.value = inside;
          dropIndicator.value =
            inside && position
              ? computeDropIndicator(toValue(editor), toValue(proseHost), position.y)
              : null;
        },
        drop: async (payload) => {
          const indicator = dropIndicator.value;
          active.value = false;
          dropIndicator.value = null;
          const current = toValue(editor);
          if (
            !toValue(visible) ||
            !current ||
            !isFileDropInside(toValue(target), payload.position) ||
            !payload.paths.length
          )
            return;
          const computed =
            indicator ?? computeDropIndicator(current, toValue(proseHost), payload.position.y);
          const position =
            computed?.insertPos ??
            current.view.posAtCoords({ left: payload.position.x, top: payload.position.y })?.pos;
          try {
            await insertSpaceTiptapImagePaths(current, payload.paths, position);
          } catch (error) {
            toast.error(t("spaces.richtext.image.uploadFailed"), { description: getErrorMessage(error) });
          }
        },
      }),
    );
  });
  onBeforeUnmount(disposer.dispose);
  return { active, dropIndicator };
}
