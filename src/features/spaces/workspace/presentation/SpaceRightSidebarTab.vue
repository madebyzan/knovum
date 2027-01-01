<script setup lang="ts">
import { Compass, Loader2, MessageCircle, Plus, X } from "@lucide/vue";
import { reactive, watch } from "vue";
import { useI18n } from "vue-i18n";

import SpacePublishPlatformMark from "../../publishing/presentation/SpacePublishPlatformMark.vue";
import type { RightSidebarTabView } from "./use-right-sidebar-tab-views";

const props = defineProps<{ view: RightSidebarTabView }>();
const emit = defineEmits<{
  activate: [];
  close: [];
  contextMenu: [];
  beginRename: [];
}>();

const { t } = useI18n();
const failedFavicons = reactive<Record<string, boolean>>({});

watch(
  () => props.view.loading,
  (loading) => {
    if (loading && props.view.faviconUrl) failedFavicons[props.view.faviconUrl] = false;
  },
);

function markFaviconFailed(url: string | undefined) {
  if (url) failedFavicons[url] = true;
}

function handleDoubleClick() {
  if (props.view.active && props.view.kind === "chat") emit("beginRename");
}
</script>

<template>
  <div
    :data-tab-id="view.id"
    :data-active="view.active"
    class="group relative flex h-(--knovum-control-height-sm) max-w-40 min-w-0 shrink-0 items-center overflow-hidden rounded-lg bg-transparent text-label text-fg-tertiary transition-[background-color,color,box-shadow] duration-120 ease-standard hover:bg-surface-control/60 hover:text-fg-primary data-[active=true]:bg-surface-raised data-[active=true]:font-medium data-[active=true]:text-fg-primary data-[active=true]:shadow-xs data-[active=true]:ring-1 data-[active=true]:ring-stroke-default/70 data-[active=true]:ring-inset data-[active=true]:hover:bg-surface-raised"
    @auxclick.middle.prevent="emit('close')"
    @contextmenu.prevent="emit('contextMenu')"
    @keydown.shift.f10.prevent="emit('contextMenu')"
  >
    <button
      type="button"
      role="tab"
      :aria-selected="view.active"
      :title="view.title"
      class="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md pr-1 pl-2.5 text-left outline-none focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus"
      @click="emit('activate')"
      @dblclick="handleDoubleClick"
    >
      <MessageCircle
        v-if="view.kind === 'chat'"
        class="size-3.5 shrink-0 text-fg-secondary"
        :stroke-width="1.6"
      />
      <template v-else-if="view.kind === 'browser'">
        <Loader2
          v-if="view.loading"
          class="size-3.5 shrink-0 animate-spin text-fg-tertiary"
          :stroke-width="1.75"
        />
        <SpacePublishPlatformMark
          v-else-if="view.platformId"
          :platform-id="view.platformId"
          class="size-3.5 shrink-0"
        />
        <img
          v-else-if="view.faviconUrl && !failedFavicons[view.faviconUrl]"
          :src="view.faviconUrl"
          alt=""
          class="size-3.5 shrink-0 rounded-sm object-contain"
          @error="markFaviconFailed(view.faviconUrl)"
        />
        <Compass v-else class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
      </template>
      <Plus v-else class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
      <span class="truncate">{{ view.title }}</span>
    </button>
    <div class="relative mr-1.5 size-4 shrink-0">
      <button
        type="button"
        :aria-label="t('spaces.space.tabs.closeNamed', { title: view.title })"
        class="absolute inset-0 grid place-items-center rounded text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:opacity-100 focus-visible:outline-1 focus-visible:outline-stroke-focus"
        :class="
          view.active ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'
        "
        @click.stop="emit('close')"
      >
        <X class="size-3" :stroke-width="1.75" />
      </button>
    </div>
  </div>
</template>
