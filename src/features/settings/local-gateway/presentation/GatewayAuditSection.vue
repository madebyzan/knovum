<script setup lang="ts">
import { ShieldCheck } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { GatewayAuditEntry } from "../../../../shared/contracts/generated/settings/GatewayAuditEntry";
import type { GatewayAuditOperation } from "../../../../shared/contracts/generated/settings/GatewayAuditOperation";
import type { GatewayAuditOutcome } from "../../../../shared/contracts/generated/settings/GatewayAuditOutcome";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiSettingsSection from "../../../../shared/ui/UiSettingsSection.vue";
import {
  GATEWAY_AUDIT_OPERATION_KEYS,
  GATEWAY_AUDIT_OUTCOME_KEYS,
  GATEWAY_SURFACE_LABEL_KEYS,
  GATEWAY_SYSTEM_ACTOR_KEYS,
} from "../local-gateway-labels";
import type { GatewaySpaceOption } from "../local-gateway-operations";

const props = defineProps<{
  entries: readonly GatewayAuditEntry[];
  spaces: readonly GatewaySpaceOption[];
}>();

const { t, d } = useI18n();

const spaceTitleById = computed(() => {
  const map = new Map<string, string>();
  for (const space of props.spaces) {
    map.set(space.id, space.kind === "inbox" ? t("spaces.space.inbox") : space.title);
  }
  return map;
});

function outcomeVariant(outcome: GatewayAuditOutcome): "success" | "danger" | "neutral" {
  if (outcome === "ok" || outcome === "deduplicated") return "success";
  if (outcome === "denied" || outcome === "error") return "danger";
  return "neutral";
}

function outcomeDotClass(outcome: GatewayAuditOutcome): string {
  if (outcome === "ok" || outcome === "deduplicated") return "bg-fg-success";
  if (outcome === "denied" || outcome === "error") return "bg-fg-danger";
  return "bg-fg-tertiary";
}

function formatActor(clientName: string): string {
  const key = GATEWAY_SYSTEM_ACTOR_KEYS[clientName];
  return key ? t(key) : clientName;
}

function formatOperation(operation: GatewayAuditOperation): string {
  return t(GATEWAY_AUDIT_OPERATION_KEYS[operation]);
}

function formatOutcome(outcome: GatewayAuditOutcome): string {
  return t(GATEWAY_AUDIT_OUTCOME_KEYS[outcome]);
}

function formatSpace(spaceId: string | null): string | undefined {
  if (!spaceId) return undefined;
  return spaceTitleById.value.get(spaceId) ?? spaceId;
}
</script>

<template>
  <UiSettingsSection>
    <div v-if="entries.length === 0" class="flex flex-col items-center px-6 py-9 text-center">
      <div class="flex size-9 items-center justify-center rounded-lg bg-surface-control text-fg-tertiary">
        <ShieldCheck class="size-4" :stroke-width="1.6" aria-hidden="true" />
      </div>
      <p class="mt-3 max-w-md text-body text-fg-secondary">
        {{ t("settings.localGateway.audit.empty") }}
      </p>
    </div>

    <div v-else class="max-h-96 divide-y divide-stroke-divider overflow-y-auto">
      <div
        v-for="entry in entries"
        :key="entry.id"
        data-testid="gateway-audit-row"
        class="flex items-start justify-between gap-4 px-4 py-2.5 text-caption"
      >
        <div class="flex min-w-0 flex-1 items-start gap-2.5">
          <span
            class="mt-1.5 size-1.5 shrink-0 rounded-full"
            :class="outcomeDotClass(entry.outcome)"
            aria-hidden="true"
          />
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span class="font-medium text-fg-primary">{{ formatActor(entry.clientName) }}</span>
              <span class="text-fg-secondary">{{ formatOperation(entry.operation) }}</span>
              <span class="text-caption-sm text-fg-tertiary">
                {{ t(GATEWAY_SURFACE_LABEL_KEYS[entry.surface]) }}
              </span>
            </div>
            <div
              v-if="entry.spaceId || entry.summary"
              class="flex items-center gap-1.5 truncate text-caption-sm text-fg-tertiary"
              :title="entry.summary ?? undefined"
            >
              <span v-if="entry.spaceId" class="shrink-0 font-medium text-fg-secondary">
                {{ formatSpace(entry.spaceId) }}
              </span>
              <span v-if="entry.spaceId && entry.summary" aria-hidden="true">/</span>
              <span v-if="entry.summary" class="truncate font-mono">{{ entry.summary }}</span>
            </div>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2 pt-0.5">
          <UiBadge :variant="outcomeVariant(entry.outcome)" size="sm">
            {{ formatOutcome(entry.outcome) }}
          </UiBadge>
          <span class="text-caption-sm text-fg-tertiary tabular-nums">
            {{ d(entry.createdAt, "short") }}
          </span>
        </div>
      </div>
    </div>
  </UiSettingsSection>
</template>
