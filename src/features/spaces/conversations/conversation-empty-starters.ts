import { Compass, FileText, Focus, ListChecks, ListTodo, Map, Scale, Waypoints } from "@lucide/vue";
import type { Component } from "vue";

import ClaimThesisIcon from "../../../shared/ui/icons/ClaimThesisIcon.vue";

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
  maxCount?: number;
}): readonly ConversationStarter[] {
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
  return (selection ? [selection, ...base] : base).slice(0, input.maxCount ?? 5);
}
