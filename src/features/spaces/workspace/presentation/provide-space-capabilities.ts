import { provide } from "vue";

import { SPACE_CAPABILITY_COMPONENTS_KEY } from "../../canvas/host/presentation/space-capability-components";
import SpaceDerivedInspection from "../../derivation/presentation/SpaceDerivedInspection.vue";
import SpaceExportMenu from "../../export/presentation/SpaceExportMenu.vue";
import SpaceKnowledgeObjectReadingSurface from "../../knowledge/presentation/SpaceKnowledgeObjectReadingSurface.vue";
import SpaceNodeKnowledgeSections from "../../knowledge/presentation/SpaceNodeKnowledgeSections.vue";
import SpaceRelatedContent from "../../knowledge/presentation/SpaceRelatedContent.vue";
import SpaceMediaKnowledge from "../../media/presentation/SpaceMediaKnowledge.vue";
import SpaceNodeTranscriptionAction from "../../media/presentation/SpaceNodeTranscriptionAction.vue";
import SpaceDocumentPublications from "../../publishing/presentation/SpaceDocumentPublications.vue";
import SpaceSourceReader from "../../reading/presentation/SpaceSourceReader.vue";
import SpaceNodeTranslationMenu from "../../translation/presentation/SpaceNodeTranslationMenu.vue";
import { isTranslatableNode } from "../../translation/translatable-node";

/**
 * Registers cross-slice capability views at the L4 Space composition root so L3 surfaces never
 * import sibling L3 feature components directly.
 */
export function provideSpaceCapabilities() {
  provide(SPACE_CAPABILITY_COMPONENTS_KEY, {
    DerivedInspection: SpaceDerivedInspection,
    DocumentPublications: SpaceDocumentPublications,
    ExportMenu: SpaceExportMenu,
    KnowledgeObjectReadingSurface: SpaceKnowledgeObjectReadingSurface,
    MediaKnowledge: SpaceMediaKnowledge,
    NodeKnowledgeSections: SpaceNodeKnowledgeSections,
    NodeTranscriptionAction: SpaceNodeTranscriptionAction,
    NodeTranslationMenu: SpaceNodeTranslationMenu,
    RelatedContent: SpaceRelatedContent,
    SourceReader: SpaceSourceReader,
    isTranslatableNode,
  });
}
