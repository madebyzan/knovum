<script setup lang="ts">
import { inject, useTemplateRef } from "vue";

import type { WikiLinkBacklink } from "../../../../shared/contracts/generated/spaces/WikiLinkBacklink";
import type { SpaceNodeExternalIndicator } from "../../../../shared/contracts/space-node-indicators";
import { SPACE_CAPABILITY_COMPONENTS_KEY } from "../../canvas/host/presentation/space-capability-components";
import SpaceDocumentBacklinks from "./SpaceDocumentBacklinks.vue";

defineProps<{
  spaceId: string | undefined;
  nodeId: string;
  backlinks: readonly WikiLinkBacklink[];
  unresolvedBacklinks: readonly WikiLinkBacklink[];
  externalIndicator: SpaceNodeExternalIndicator | undefined;
}>();

const capabilities = inject(SPACE_CAPABILITY_COMPONENTS_KEY, undefined);
const backlinksPanel = useTemplateRef<InstanceType<typeof SpaceDocumentBacklinks>>("backlinksPanel");
const publicationsPanel = useTemplateRef<{ revealPublications?: () => void }>("publicationsPanel");

defineExpose({
  revealBacklinks: () => backlinksPanel.value?.revealBacklinks(),
  revealPublications: () => publicationsPanel.value?.revealPublications?.(),
});
</script>

<template>
  <SpaceDocumentBacklinks
    ref="backlinksPanel"
    :backlinks="backlinks"
    :unresolved-backlinks="unresolvedBacklinks"
  />
  <component
    :is="capabilities.DocumentPublications"
    v-if="capabilities?.DocumentPublications && spaceId"
    ref="publicationsPanel"
    :space-id="spaceId"
    :node-id="nodeId"
    :indicator="externalIndicator"
  />
</template>
