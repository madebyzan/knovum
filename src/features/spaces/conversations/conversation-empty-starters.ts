import {
  Compass,
  Feather,
  FileCheck2,
  FileEdit,
  FileText,
  Focus,
  ListChecks,
  ListTodo,
  Map,
  Scale,
  Waypoints,
} from "@lucide/vue";
import type { Component } from "vue";

import ClaimThesisIcon from "../../../shared/ui/icons/ClaimThesisIcon.vue";

export type ConversationStarterSurface = "canvas" | "document" | "publish";

export interface ConversationStarter {
  readonly id: string;
  readonly icon: Component;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly promptKey: string;
  readonly accent?: boolean;
  readonly attachSelection?: boolean;
  readonly params?: Readonly<Record<string, string | number>>;
}

const POPULATED_STARTERS = {
  overview: {
    id: "overview",
    icon: Map,
    titleKey: "spaces.conversation.empty.overview",
    descriptionKey: "spaces.conversation.empty.overviewDesc",
    promptKey: "spaces.conversation.empty.overviewPrompt",
  },
  brief: {
    id: "brief",
    icon: FileText,
    titleKey: "spaces.conversation.empty.brief",
    descriptionKey: "spaces.conversation.empty.briefDesc",
    promptKey: "spaces.conversation.empty.briefPrompt",
  },
  compare: {
    id: "compare",
    icon: Waypoints,
    titleKey: "spaces.conversation.empty.compare",
    descriptionKey: "spaces.conversation.empty.compareDesc",
    promptKey: "spaces.conversation.empty.comparePrompt",
  },
  takeaways: {
    id: "takeaways",
    icon: ListChecks,
    titleKey: "spaces.conversation.empty.takeaways",
    descriptionKey: "spaces.conversation.empty.takeawaysDesc",
    promptKey: "spaces.conversation.empty.takeawaysPrompt",
  },
  gaps: {
    id: "gaps",
    icon: Compass,
    titleKey: "spaces.conversation.empty.gaps",
    descriptionKey: "spaces.conversation.empty.gapsDesc",
    promptKey: "spaces.conversation.empty.gapsPrompt",
  },
  actions: {
    id: "actions",
    icon: ListTodo,
    titleKey: "spaces.conversation.empty.actions",
    descriptionKey: "spaces.conversation.empty.actionsDesc",
    promptKey: "spaces.conversation.empty.actionsPrompt",
  },
} satisfies Record<string, ConversationStarter>;

const EMPTY_STARTERS: readonly ConversationStarter[] = [
  {
    id: "draft",
    icon: FileText,
    titleKey: "spaces.conversation.empty.draft",
    descriptionKey: "spaces.conversation.empty.draftDesc",
    promptKey: "spaces.conversation.empty.draftPrompt",
  },
  {
    id: "plan",
    icon: Compass,
    titleKey: "spaces.conversation.empty.plan",
    descriptionKey: "spaces.conversation.empty.planDesc",
    promptKey: "spaces.conversation.empty.planPrompt",
  },
  {
    id: "questions",
    icon: ClaimThesisIcon,
    titleKey: "spaces.conversation.empty.questions",
    descriptionKey: "spaces.conversation.empty.questionsDesc",
    promptKey: "spaces.conversation.empty.questionsPrompt",
  },
  {
    id: "decision",
    icon: Scale,
    titleKey: "spaces.conversation.empty.decision",
    descriptionKey: "spaces.conversation.empty.decisionDesc",
    promptKey: "spaces.conversation.empty.decisionPrompt",
  },
];

const DOCUMENT_STARTERS: readonly ConversationStarter[] = [
  {
    id: "doc-review",
    icon: FileEdit,
    titleKey: "spaces.conversation.empty.docReview",
    descriptionKey: "spaces.conversation.empty.docReviewDesc",
    promptKey: "spaces.conversation.empty.docReviewPrompt",
    accent: true,
    attachSelection: true,
  },
  {
    id: "doc-verify",
    icon: FileCheck2,
    titleKey: "spaces.conversation.empty.docVerify",
    descriptionKey: "spaces.conversation.empty.docVerifyDesc",
    promptKey: "spaces.conversation.empty.docVerifyPrompt",
    attachSelection: true,
  },
  {
    id: "doc-summarize",
    icon: ListChecks,
    titleKey: "spaces.conversation.empty.docSummarize",
    descriptionKey: "spaces.conversation.empty.docSummarizeDesc",
    promptKey: "spaces.conversation.empty.docSummarizePrompt",
    attachSelection: true,
  },
  {
    id: "doc-expand",
    icon: Compass,
    titleKey: "spaces.conversation.empty.docExpand",
    descriptionKey: "spaces.conversation.empty.docExpandDesc",
    promptKey: "spaces.conversation.empty.docExpandPrompt",
    attachSelection: true,
  },
];

const PUBLISH_STARTERS: readonly ConversationStarter[] = [
  {
    id: "publish-hooks",
    icon: Feather,
    titleKey: "spaces.conversation.empty.publishHooks",
    descriptionKey: "spaces.conversation.empty.publishHooksDesc",
    promptKey: "spaces.conversation.empty.publishHooksPrompt",
    accent: true,
    attachSelection: true,
  },
  {
    id: "publish-fact-check",
    icon: FileCheck2,
    titleKey: "spaces.conversation.empty.publishFactCheck",
    descriptionKey: "spaces.conversation.empty.publishFactCheckDesc",
    promptKey: "spaces.conversation.empty.publishFactCheckPrompt",
    attachSelection: true,
  },
  {
    id: "publish-sharpen",
    icon: FileEdit,
    titleKey: "spaces.conversation.empty.publishSharpen",
    descriptionKey: "spaces.conversation.empty.publishSharpenDesc",
    promptKey: "spaces.conversation.empty.publishSharpenPrompt",
    attachSelection: true,
  },
];

const SELECTION_SINGLE: ConversationStarter = {
  id: "selection-single",
  icon: Focus,
  titleKey: "spaces.conversation.empty.selectionSingle",
  descriptionKey: "spaces.conversation.empty.selectionSingleDesc",
  promptKey: "spaces.conversation.empty.selectionSinglePrompt",
};

const SELECTION_MULTI: ConversationStarter = {
  id: "selection-multi",
  icon: Focus,
  titleKey: "spaces.conversation.empty.selectionMulti",
  descriptionKey: "spaces.conversation.empty.selectionMultiDesc",
  promptKey: "spaces.conversation.empty.selectionMultiPrompt",
};

export function buildEmptyConversationStarters(input: {
  sourceCount: number;
  selectedTitles: readonly string[];
  surfaceKind?: ConversationStarterSurface;
  maxCount?: number;
}): readonly ConversationStarter[] {
  const limit = input.maxCount ?? 5;
  if (input.surfaceKind === "document") return DOCUMENT_STARTERS.slice(0, limit);
  if (input.surfaceKind === "publish") return PUBLISH_STARTERS.slice(0, limit);
  const count = input.selectedTitles.length;
  const selection =
    count === 0
      ? undefined
      : {
          ...(count === 1 ? SELECTION_SINGLE : SELECTION_MULTI),
          accent: true,
          attachSelection: true,
          params: count === 1 ? { title: input.selectedTitles[0]! } : { count },
        };
  const base: readonly ConversationStarter[] =
    input.sourceCount > 0
      ? [
          POPULATED_STARTERS.overview,
          POPULATED_STARTERS.brief,
          input.sourceCount >= 2 ? POPULATED_STARTERS.compare : POPULATED_STARTERS.takeaways,
          POPULATED_STARTERS.gaps,
          POPULATED_STARTERS.actions,
        ]
      : EMPTY_STARTERS;
  return (selection ? [selection, ...base] : base).slice(0, limit);
}
