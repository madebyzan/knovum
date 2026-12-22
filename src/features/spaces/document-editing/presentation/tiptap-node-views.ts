import SpaceTiptapCalloutView from "./SpaceTiptapCalloutView.vue";
import SpaceTiptapCodeBlockView from "./SpaceTiptapCodeBlockView.vue";
import SpaceTiptapEditorialSplitView from "./SpaceTiptapEditorialSplitView.vue";
import SpaceTiptapImageGroupView from "./SpaceTiptapImageGroupView.vue";
import SpaceTiptapImageView from "./SpaceTiptapImageView.vue";
import SpaceTiptapTocView from "./SpaceTiptapTocView.vue";
import SpaceTiptapToggleView from "./SpaceTiptapToggleView.vue";
import SpaceTiptapWikiLinkView from "./SpaceTiptapWikiLinkView.vue";

export const SPACE_TIPTAP_NODE_VIEWS = {
  codeBlock: SpaceTiptapCodeBlockView,
  callout: SpaceTiptapCalloutView,
  editorialSplit: SpaceTiptapEditorialSplitView,
  image: SpaceTiptapImageView,
  imageGroup: SpaceTiptapImageGroupView,
  tableOfContents: SpaceTiptapTocView,
  toggleBlock: SpaceTiptapToggleView,
  wikiLink: SpaceTiptapWikiLinkView,
};
