<script setup lang="ts">
import { computed } from "vue";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { PLATFORM_BRAND_MARKS } from "./platform-brand-marks";

const props = withDefaults(
  defineProps<{
    platformId: SocialPlatformId;
    monochrome?: boolean;
  }>(),
  { monochrome: false },
);

const mark = computed(() => PLATFORM_BRAND_MARKS[props.platformId]);
const isAdaptiveX = computed(() => props.platformId === "x" && !props.monochrome);
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    class="shrink-0"
    :class="isAdaptiveX ? 'text-fg-primary' : ''"
  >
    <template v-for="(layer, idx) in mark.layers" :key="idx">
      <path
        v-if="layer.kind === 'path'"
        :d="layer.d"
        :fill="monochrome ? (layer.monoFill ?? 'currentColor') : layer.fill"
      />
      <rect
        v-else-if="layer.kind === 'rect'"
        :x="layer.x"
        :y="layer.y"
        :width="layer.width"
        :height="layer.height"
        :rx="layer.rx"
        :fill="monochrome ? (layer.monoFill ?? 'currentColor') : layer.fill"
      />
      <circle
        v-else-if="layer.kind === 'circle'"
        :cx="layer.cx"
        :cy="layer.cy"
        :r="layer.r"
        :fill="monochrome ? (layer.monoFill ?? 'currentColor') : layer.fill"
      />
      <text
        v-else
        :x="layer.x"
        :y="layer.y"
        text-anchor="middle"
        :fill="monochrome ? (layer.monoFill ?? 'currentColor') : layer.fill"
        :font-size="layer.fontSize"
        :font-weight="layer.fontWeight"
        :letter-spacing="layer.letterSpacing"
        font-family="'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif"
      >
        {{ layer.text }}
      </text>
    </template>
  </svg>
</template>
