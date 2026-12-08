<script setup lang="ts">
defineProps<{ title?: string | undefined; description?: string | undefined }>();
</script>

<template>
  <section class="min-w-0">
    <header
      v-if="title || description || $slots.actions"
      class="mb-2 flex items-end justify-between gap-4 px-0.5"
    >
      <div v-if="title || description" class="min-w-0 flex-1">
        <h2 v-if="title" class="m-0 text-title-sm font-semibold tracking-title text-fg-primary">
          {{ title }}
        </h2>
        <p v-if="description" class="mt-0.5 text-caption text-fg-secondary">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
        <slot name="actions" />
      </div>
    </header>
    <div class="min-w-0 overflow-hidden rounded-panel border border-stroke-default bg-surface-raised">
      <slot />
    </div>
  </section>
</template>
