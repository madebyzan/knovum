<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useExecutionCatalogQuery } from "../../../../foundation/ai/use-execution-catalog-query";
import type { ExecutionSource } from "../../../../shared/contracts/generated/ai/ExecutionSource";

const props = defineProps<{ source: ExecutionSource }>();
const { t } = useI18n();
const catalog = useExecutionCatalogQuery({ detectInstallations: false });
const label = computed(() => {
  const source = props.source;
  if (source.type === "model") return t("ai.execution.model", source);
  const name =
    catalog.data.value?.agents.find(({ kind }) => kind === source.runtimeKind)?.displayName ??
    source.runtimeKind;
  return t("ai.execution.desktopAgent", { name });
});
</script>

<template>
  <span>{{ label }}</span>
</template>
