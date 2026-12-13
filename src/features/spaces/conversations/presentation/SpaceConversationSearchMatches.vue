<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { z } from "zod";

import { knowledgeLocatorSchema } from "../../model/knowledge/schema/chunk";
import { useSpaceStore } from "../../session/space-store";

const props = defineProps<{ value: unknown }>();
const store = useSpaceStore();
const { t } = useI18n();

const passageMatchSchema = z
  .object({
    nodeId: z.string().min(1),
    chunkId: z.string().min(1),
    title: z.string().nullable(),
    preview: z.string(),
    sourceRevision: z.string().min(1).optional(),
    locator: knowledgeLocatorSchema,
  })
  .passthrough();

const nodeSurveyMatchSchema = z
  .object({
    nodeId: z.string().min(1),
    title: z.string().nullable(),
    topChunkId: z.string().min(1),
    topPreview: z.string(),
    topLocator: knowledgeLocatorSchema,
  })
  .passthrough();

const searchItemSchema = z.union([passageMatchSchema, nodeSurveyMatchSchema]);

const searchResponseSchema = z
  .object({
    type: z.literal("projection"),
    projection: z.union([
      z.array(searchItemSchema),
      z
        .object({
          results: z.array(searchItemSchema),
        })
        .passthrough(),
    ]),
  })
  .passthrough();

type PassageMatch = z.infer<typeof passageMatchSchema>;
type NodeSurveyMatch = z.infer<typeof nodeSurveyMatchSchema>;

function isPassageMatch(item: PassageMatch | NodeSurveyMatch): item is PassageMatch {
  return typeof item.chunkId === "string";
}

const parsed = computed(() => searchResponseSchema.safeParse(props.value));
const matches = computed(() => {
  const response = parsed.value;
  if (!response.success) return [];
  const rawItems = Array.isArray(response.data.projection)
    ? response.data.projection
    : response.data.projection.results;
  return rawItems.map((item) =>
    isPassageMatch(item)
      ? {
          nodeId: item.nodeId,
          chunkId: item.chunkId,
          title: item.title,
          preview: item.preview,
          locator: item.locator,
          key: `${item.nodeId}:${item.chunkId}:${item.sourceRevision ?? ""}`,
        }
      : {
          nodeId: item.nodeId,
          chunkId: item.topChunkId,
          title: item.title,
          preview: item.topPreview,
          locator: item.topLocator,
          key: `${item.nodeId}:${item.topChunkId}`,
        },
  );
});
</script>

<template>
  <section class="mt-2 text-caption">
    <p class="text-fg-tertiary">
      {{ t("spaces.conversation.sources", { count: matches.length }) }}
    </p>
    <p v-if="!parsed.success" class="mt-1 text-fg-danger" role="alert">
      {{ t("spaces.conversation.activity.invalidResult") }}
    </p>
    <p v-else-if="!matches.length" class="mt-1 text-fg-tertiary">
      {{ t("spaces.conversation.activity.noSources") }}
    </p>
    <ul class="mt-2 space-y-1.5">
      <li v-for="match in matches" :key="match.key" class="rounded-md bg-surface-control p-2">
        <button
          type="button"
          class="text-left font-medium text-fg-accent hover:underline"
          @click="
            store.openSource({
              nodeId: match.nodeId,
              chunkId: match.chunkId,
              nodeTitle: match.title ?? match.nodeId,
              locator: match.locator,
              text: match.preview,
            })
          "
        >
          {{ match.title ?? match.nodeId }}
        </button>
        <p class="mt-1 line-clamp-3 text-fg-secondary">{{ match.preview }}</p>
      </li>
    </ul>
  </section>
</template>
