<script setup lang="ts">
import { defineAsyncComponent } from "vue";

import { useRightSidebarTabActions } from "./use-right-sidebar-tab-actions";

defineProps<{ active: boolean }>();

const SpaceBrowserStage = defineAsyncComponent(
  () => import("../../browser/presentation/SpaceBrowserStage.vue"),
);

const { openChatTab } = useRightSidebarTabActions();
</script>

<template>
  <SpaceBrowserStage :active="active" class="h-full" @open-chat="openChatTab('')" />
</template>
