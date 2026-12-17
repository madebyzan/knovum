<script setup lang="ts">
import { onBeforeUnmount, watch } from "vue";

import type { PdfReaderSession } from "../pdf-editor-params";

/** Serialize thumbnail renders (1 at a time) at 144 CSS px so sidebar thumbs never contend with main pages. */
const MAX_CONCURRENT_RENDERS = 1;
const THUMBNAIL_RENDER_WIDTH_PX = 144;

const props = withDefaults(
  defineProps<{
    active?: boolean;
    session?: PdfReaderSession | undefined;
    pageCount: number;
    currentPage: number;
    highlightedPages: ReadonlySet<number>;
  }>(),
  { active: true },
);

const emit = defineEmits<{ select: [page: number] }>();

const canvases = new Map<number, HTMLCanvasElement>();
const visiblePages = new Set<number>();
const rendered = new Set<number>();
const inFlight = new Set<number>();
const failed = new Set<number>();
let observer: IntersectionObserver | undefined;
let activeAbort: AbortController | undefined;
let generation = 0;

function abortActiveRenders() {
  activeAbort?.abort();
  activeAbort = undefined;
  inFlight.clear();
}

function ensureActiveAbort(): AbortSignal {
  if (!activeAbort || activeAbort.signal.aborted) {
    activeAbort = new AbortController();
  }
  return activeAbort.signal;
}

function startThumbnailRender(
  session: PdfReaderSession,
  page: number,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
) {
  const token = generation;
  inFlight.add(page);
  void session
    .renderThumbnail(page, canvas, THUMBNAIL_RENDER_WIDTH_PX, signal)
    .then((completed) => {
      if (token !== generation) return undefined;
      if (completed) rendered.add(page);
      else if (!signal.aborted) failed.add(page);
      return undefined;
    })
    .catch(() => {
      if (token === generation && !signal.aborted) failed.add(page);
      return undefined;
    })
    .finally(() => {
      if (token !== generation) return;
      inFlight.delete(page);
      if (props.active) drainRenderQueue();
    });
}

function drainRenderQueue() {
  const session = props.session;
  if (!session || !props.active) return;
  const signal = ensureActiveAbort();
  for (const page of visiblePages) {
    if (inFlight.size >= MAX_CONCURRENT_RENDERS) return;
    if (rendered.has(page) || inFlight.has(page) || failed.has(page)) continue;
    const canvas = canvases.get(page);
    if (!canvas) continue;
    startThumbnailRender(session, page, canvas, signal);
  }
}

function ensureObserver() {
  if (observer || typeof IntersectionObserver === "undefined") return;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const page = Number((entry.target as HTMLElement).dataset.thumbPage);
        if (!Number.isInteger(page)) continue;
        if (entry.isIntersecting) visiblePages.add(page);
        else visiblePages.delete(page);
      }
      if (props.active) drainRenderQueue();
    },
    { rootMargin: "180px" },
  );
}

function pauseObserver() {
  observer?.disconnect();
  observer = undefined;
}

function resumeObserver() {
  if (!props.active || !props.session) return;
  ensureObserver();
  for (const canvas of canvases.values()) {
    observer?.observe(canvas);
  }
  drainRenderQueue();
}

function registerCanvas(page: number, el: unknown) {
  const prev = canvases.get(page);
  if (prev && observer) observer.unobserve(prev);
  if (el instanceof HTMLCanvasElement) {
    canvases.set(page, el);
    if (props.active) {
      ensureObserver();
      observer?.observe(el);
    }
  } else {
    canvases.delete(page);
    visiblePages.delete(page);
  }
}

watch(
  () => props.active,
  (active) => {
    if (!active) {
      generation += 1;
      abortActiveRenders();
      pauseObserver();
      return;
    }
    resumeObserver();
  },
  { flush: "sync" },
);

watch(
  () => props.session,
  () => {
    generation += 1;
    rendered.clear();
    failed.clear();
    abortActiveRenders();
    pauseObserver();
    if (!props.session || !props.active) return;
    resumeObserver();
  },
);

onBeforeUnmount(() => {
  generation += 1;
  abortActiveRenders();
  pauseObserver();
  for (const canvas of canvases.values()) {
    canvas.width = 0;
    canvas.height = 0;
  }
  canvases.clear();
  visiblePages.clear();
  rendered.clear();
  failed.clear();
});
</script>

<template>
  <div class="space-y-3 p-2.5">
    <button
      v-for="page in pageCount"
      :key="page"
      type="button"
      class="group flex w-full flex-col items-center gap-1 text-center"
      @click="emit('select', page)"
    >
      <div
        class="relative mx-auto w-full max-w-[132px] overflow-hidden rounded-[4px] border bg-white shadow-2xs transition-all"
        :class="
          page === currentPage
            ? 'border-surface-accent ring-2 ring-surface-accent/35'
            : 'border-stroke-divider group-hover:border-stroke-strong'
        "
      >
        <canvas
          :ref="(el) => registerCanvas(page, el)"
          :data-thumb-page="page"
          class="block h-auto min-h-16 w-full"
        />
        <span
          v-if="highlightedPages.has(page)"
          class="absolute top-1.5 right-1.5 size-2 rounded-full bg-amber-400 ring-2 ring-white"
        />
      </div>
      <span
        class="text-[11px] tabular-nums"
        :class="page === currentPage ? 'font-semibold text-fg-primary' : 'text-fg-tertiary'"
      >
        {{ page }}
      </span>
    </button>
  </div>
</template>
