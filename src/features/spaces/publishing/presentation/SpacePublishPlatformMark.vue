<script setup lang="ts">
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";

defineProps<{
  platformId: SocialPlatformId;
}>();
</script>

<template>
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="platformId === 'wechat_official'">
      <path d="M8.5 4.2c-3.1 0-5.6 2-5.6 4.5 0 1.4.8 2.6 2 3.4l-.5 1.8 1.9-.9c.7.2 1.4.3 2.2.3" />
      <path
        d="M12.4 8.2c-2.6 0-4.7 1.7-4.7 3.8s2.1 3.8 4.7 3.8c.6 0 1.2-.1 1.7-.3l1.6.8-.4-1.5c1-.7 1.8-1.7 1.8-2.8 0-2.1-2.1-3.8-4.7-3.8Z"
      />
      <circle cx="10.8" cy="11.6" r="0.65" fill="currentColor" stroke="none" />
      <circle cx="14" cy="11.6" r="0.65" fill="currentColor" stroke="none" />
    </template>

    <template v-else-if="platformId === 'xiaohongshu'">
      <rect x="3.5" y="3.5" width="13" height="13" rx="3.2" />
      <path d="M7.2 7.2h5.6M7.2 10h4.2M7.2 12.8h5.6" />
    </template>

    <template v-else-if="platformId === 'zhihu'">
      <rect x="3.5" y="3.5" width="13" height="13" rx="3.2" />
      <path d="M7.4 7.2h5.2L7.4 12.8h5.2" />
    </template>

    <template v-else-if="platformId === 'juejin'">
      <path d="M10 4.2 14.2 7.5 10 10.8 5.8 7.5Z" />
      <path d="M5.2 10.8 10 14.5l4.8-3.7" />
      <path d="M6.4 13.8 10 16.5l3.6-2.7" />
    </template>

    <template v-else-if="platformId === 'csdn'">
      <path d="M14.5 6.4A5.5 5.5 0 1 0 14.5 13.6" />
      <path d="M9.6 8.2 7.8 10l1.8 1.8M12.4 8.2 14.2 10l-1.8 1.8" />
    </template>

    <template v-else-if="platformId === 'x'">
      <path d="M4.6 4.6 15.4 15.4" />
      <path d="M15.4 4.6 4.6 15.4" />
    </template>

    <template v-else-if="platformId === 'linkedin'">
      <rect x="3.5" y="3.5" width="13" height="13" rx="2.8" />
      <path d="M7 9v4.2" />
      <circle cx="7" cy="6.8" r="0.7" fill="currentColor" stroke="none" />
      <path d="M10 13.2V9m0 1.4a1.8 1.8 0 0 1 3.4.8v2" />
    </template>

    <template v-else-if="platformId === 'reddit'">
      <circle cx="10" cy="11.6" r="4.6" />
      <path d="M10 7 11.2 4.3l2.6.6" />
      <circle cx="14.7" cy="5.1" r="1" />
      <circle cx="8.3" cy="11.2" r="0.65" fill="currentColor" stroke="none" />
      <circle cx="11.7" cy="11.2" r="0.65" fill="currentColor" stroke="none" />
      <path d="M8.4 13.4c.5.5 1.1.7 1.6.7s1.1-.2 1.6-.7" />
    </template>

    <template v-else>
      <rect x="2.8" y="4.8" width="14.4" height="10.4" rx="2.8" />
      <path d="M8.7 7.8v4.4l3.8-2.2-3.8-2.2Z" fill="currentColor" stroke="none" />
    </template>
  </svg>
</template>
