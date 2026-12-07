<script setup lang="ts">
import { Check, ChevronDown, ChevronRight, Copy } from "@lucide/vue";
import { onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiCopyButton from "../../../../shared/ui/UiCopyButton.vue";
import { useClipboardCopy } from "../../../../shared/ui/use-clipboard-copy";
import type { LocalBridgeAuthMode, LocalBridgeEndpointGuide } from "../gateway-connection-guide";

defineProps<{
  endpoints: readonly LocalBridgeEndpointGuide[];
}>();

const { t } = useI18n();
const expandedId = ref<LocalBridgeEndpointGuide["id"] | null>("captures");
const copiedCurlId = ref<string | null>(null);
const { copy } = useClipboardCopy();
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

onUnmounted(() => {
  if (copiedTimer !== undefined) clearTimeout(copiedTimer);
});

const AUTH_LABEL_KEYS: Record<LocalBridgeAuthMode, string> = {
  bearer: "settings.localGateway.snippets.endpoints.authBearer",
  pairing: "settings.localGateway.snippets.endpoints.authPairing",
  none: "settings.localGateway.snippets.endpoints.authNone",
};

function toggle(id: LocalBridgeEndpointGuide["id"]) {
  expandedId.value = expandedId.value === id ? null : id;
}

async function copyCurl(endpoint: LocalBridgeEndpointGuide) {
  await copy(endpoint.curlCommand);
  copiedCurlId.value = endpoint.id;
  if (copiedTimer !== undefined) clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => {
    if (copiedCurlId.value === endpoint.id) copiedCurlId.value = null;
  }, 1500);
}
</script>

<template>
  <div
    data-testid="gateway-bridge-api-reference"
    class="max-h-80 divide-y divide-stroke-divider overflow-y-auto rounded-lg border border-stroke-default bg-surface-muted/60"
  >
    <div v-for="endpoint in endpoints" :key="endpoint.id">
      <button
        type="button"
        :data-testid="`gateway-bridge-endpoint-${endpoint.id}`"
        :aria-expanded="expandedId === endpoint.id"
        class="flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors duration-100 hover:bg-surface-control-hover/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus"
        @click="toggle(endpoint.id)"
      >
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <UiBadge
            size="sm"
            :variant="endpoint.method === 'POST' ? 'accent' : 'neutral'"
            :class="endpoint.method === 'GET' ? 'bg-surface-control font-mono' : 'font-mono'"
          >
            {{ endpoint.method }}
          </UiBadge>
          <code class="shrink-0 font-mono text-caption font-medium text-fg-primary">
            {{ endpoint.path }}
          </code>
          <span class="min-w-0 flex-1 truncate text-caption text-fg-secondary">
            {{ t(endpoint.summaryKey) }}
          </span>
        </div>
        <div class="flex shrink-0 items-center gap-1.5 text-caption-sm text-fg-tertiary">
          <span>{{ t(AUTH_LABEL_KEYS[endpoint.auth]) }}</span>
          <ChevronDown v-if="expandedId === endpoint.id" class="size-3.5" aria-hidden="true" />
          <ChevronRight v-else class="size-3.5" aria-hidden="true" />
        </div>
      </button>

      <div
        v-if="expandedId === endpoint.id"
        class="space-y-2 border-t border-stroke-divider bg-surface-raised/85 px-3 py-2.5"
      >
        <div class="flex items-center justify-between gap-2">
          <code class="min-w-0 flex-1 truncate font-mono text-caption-sm text-fg-secondary select-all">
            {{ endpoint.url }}
          </code>
          <UiButton
            size="sm"
            variant="ghost"
            :data-testid="`gateway-bridge-copy-curl-${endpoint.id}`"
            class="h-6 px-2 text-caption-sm"
            @click="copyCurl(endpoint)"
          >
            <Check v-if="copiedCurlId === endpoint.id" class="size-3 text-fg-accent" />
            <Copy v-else class="size-3" />
            <span>
              {{
                copiedCurlId === endpoint.id
                  ? t("common.copied")
                  : t("settings.localGateway.snippets.endpoints.copyCurl")
              }}
            </span>
          </UiButton>
        </div>

        <div
          v-if="endpoint.sampleBody"
          class="relative overflow-hidden rounded-md border border-stroke-default bg-surface-muted/70"
        >
          <UiCopyButton :text="endpoint.sampleBody" class="absolute top-1.5 right-1.5" />
          <pre
            class="max-h-60 overflow-auto py-2 pr-10 pl-2.5 font-mono text-caption-sm leading-relaxed text-fg-primary select-all"
          ><code>{{ endpoint.annotatedBody ?? endpoint.sampleBody }}</code></pre>
        </div>
      </div>
    </div>
  </div>
</template>
