import { useRafFn } from "@vueuse/core";
import { nextTick, ref, toValue, watch, type MaybeRefOrGetter } from "vue";

import { activeHeadingFromScroll, type spaceTiptapHeadings } from "./tiptap-outline";

function headingElement(
  editor: Parameters<typeof activeHeadingFromScroll>[0],
  position: number,
): HTMLElement | undefined {
  const node = editor?.view.nodeDOM(position);
  return node instanceof HTMLElement ? node : undefined;
}

export function useHeadingNavigation(
  scrollRoot: MaybeRefOrGetter<HTMLElement | null>,
  editor: () => Parameters<typeof activeHeadingFromScroll>[0],
  headings: () => ReturnType<typeof spaceTiptapHeadings>,
) {
  const activeHeadingId = ref<string>();
  const syncRaf = useRafFn(
    () => {
      activeHeadingId.value = activeHeadingFromScroll(editor(), headings(), toValue(scrollRoot) ?? undefined);
    },
    { immediate: false, once: true },
  );
  const revealHeading = (position: number) => {
    const root = toValue(scrollRoot);
    const target = headingElement(editor(), position);
    if (!root || !target) return;
    const top = root.scrollTop + target.getBoundingClientRect().top - root.getBoundingClientRect().top - 72;
    root.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  };
  watch(headings, () => void nextTick(() => syncRaf.resume()));
  return { activeHeadingId, revealHeading, syncActiveHeading: () => syncRaf.resume() };
}
