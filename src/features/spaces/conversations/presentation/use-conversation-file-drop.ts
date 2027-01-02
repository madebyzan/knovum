import { onBeforeUnmount, onMounted, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { isFileDropInside, listenFileDrops } from "../../../../foundation/desktop/file-drop";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { createAsyncDisposer } from "../../../../foundation/lifecycle/async-disposer";
import { toast } from "../../../../shared/ui/toast";

interface ConversationFileDropOptions {
  /** Files are being chosen in the picker: a drop would race it, so it is ignored. */
  readonly blocked: () => boolean;
  readonly drop: (paths: string[]) => void;
}

/**
 * Files dropped from the system onto the composer. `hovering` is whether a drag is over it now; the
 * listener lives as long as the composer.
 */
export function useConversationFileDrop(
  zone: MaybeRefOrGetter<HTMLElement | null>,
  options: ConversationFileDropOptions,
) {
  const hovering = shallowRef(false);
  const listener = createAsyncDisposer();
  onMounted(() => {
    void listener
      .attach(
        listenFileDrops({
          hover(active, position) {
            hovering.value = active && !options.blocked() && isFileDropInside(toValue(zone), position);
          },
          drop({ paths, position }) {
            hovering.value = false;
            if (paths.length && !options.blocked() && isFileDropInside(toValue(zone), position))
              options.drop(paths);
          },
        }),
      )
      .catch((error) => toast.error(getErrorMessage(error)));
  });
  onBeforeUnmount(listener.dispose);
  return { hovering };
}
