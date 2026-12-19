<script setup lang="ts">
import { computed } from "vue";

import type { CanvasNodePresentationContext } from "../../../canvas/core/preview-policy";
import type { SpaceWebsitePayload } from "../../../model/nodes/node-payload";
import SpaceCanvasGitHubRepository from "./SpaceCanvasGitHubRepository.vue";
import SpaceCanvasTwitterPost from "./SpaceCanvasTwitterPost.vue";
import SpaceCanvasWebsiteBookmark from "./SpaceCanvasWebsiteBookmark.vue";
import SpaceCanvasWebsiteHero from "./SpaceCanvasWebsiteHero.vue";
import { showsWebsitePreviewImage, websitePreviewSource } from "./website-projection";

const props = defineProps<{
  id: string;
  data: SpaceWebsitePayload;
  frame?: { width: number; height: number } | undefined;
  presentationContext: CanvasNodePresentationContext;
}>();

const host = computed(() => {
  try {
    return new URL(props.data.url).hostname.replace(/^www\./u, "");
  } catch {
    return props.data.url;
  }
});

const isTwitter = computed(() => host.value === "x.com" || host.value === "twitter.com");
const isGitHub = computed(() => host.value === "github.com");

const previewSource = computed(() => websitePreviewSource(props.data));
const showsPreview = computed(() => showsWebsitePreviewImage(props.presentationContext));

const hasHeroPreview = computed(() => Boolean(showsPreview.value && previewSource.value));
</script>

<template>
  <SpaceCanvasTwitterPost
    v-if="isTwitter"
    :id="id"
    :data="data"
    :host="host"
    :frame="frame"
    :presentation-context="presentationContext"
  />
  <SpaceCanvasGitHubRepository
    v-else-if="isGitHub"
    :id="id"
    :data="data"
    :host="host"
    :frame="frame"
    :presentation-context="presentationContext"
  />
  <SpaceCanvasWebsiteHero
    v-else-if="hasHeroPreview"
    :id="id"
    :data="data"
    :host="host"
    :frame="frame"
    :presentation-context="presentationContext"
  />
  <SpaceCanvasWebsiteBookmark
    v-else
    :id="id"
    :data="data"
    :host="host"
    :frame="frame"
    :presentation-context="presentationContext"
  />
</template>
