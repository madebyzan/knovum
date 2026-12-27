import {
  ArrowRightLeft,
  AudioLines,
  BookOpen,
  CircleHelp,
  Code2,
  File,
  FileText,
  Film,
  FlaskConical,
  GitBranch,
  Globe2,
  Image,
  KeyRound,
  Lightbulb,
  MessageSquareQuote,
  Quote,
  StickyNote,
  Type,
} from "@lucide/vue";

import {
  systemKnowledgeObjectKind,
  type SystemKnowledgeObjectKind,
} from "../../../model/knowledge/object-types";
import type { SpaceNodeKind } from "../../../model/nodes/node-payload";

const ICON_BY_NODE_KIND = {
  website: Globe2,
  markdown: FileText,
  note: StickyNote,
  text: Type,
  audio: AudioLines,
  credential: KeyRound,
  code: Code2,
  image: Image,
  video: Film,
  object: MessageSquareQuote,
  portal: ArrowRightLeft,
  file: File,
} satisfies Record<SpaceNodeKind, typeof File>;

const ICON_BY_KNOWLEDGE_OBJECT_KIND = {
  claim: Lightbulb,
  evidence: Quote,
  question: CircleHelp,
  decision: GitBranch,
  concept: BookOpen,
  experiment: FlaskConical,
} satisfies Record<SystemKnowledgeObjectKind, typeof File>;

export function nodeIcon(kind: string) {
  return (ICON_BY_NODE_KIND as Record<string, typeof File>)[kind] ?? File;
}

export function knowledgeObjectIcon(objectTypeId: string) {
  const kind = systemKnowledgeObjectKind(objectTypeId);
  return kind ? ICON_BY_KNOWLEDGE_OBJECT_KIND[kind] : MessageSquareQuote;
}
