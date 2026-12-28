import {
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
  Quote,
  StickyNote,
  Type,
} from "@lucide/vue";
import type { Component } from "vue";

import ClaimThesisIcon from "../../../../../shared/ui/icons/ClaimThesisIcon.vue";
import KnowledgeObjectIcon from "../../../../../shared/ui/icons/KnowledgeObjectIcon.vue";
import SpatialPortalIcon from "../../../../../shared/ui/icons/SpatialPortalIcon.vue";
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
  object: KnowledgeObjectIcon,
  portal: SpatialPortalIcon,
  file: File,
} satisfies Record<SpaceNodeKind, Component>;

const ICON_BY_KNOWLEDGE_OBJECT_KIND = {
  claim: ClaimThesisIcon,
  evidence: Quote,
  question: CircleHelp,
  decision: GitBranch,
  concept: BookOpen,
  experiment: FlaskConical,
} satisfies Record<SystemKnowledgeObjectKind, Component>;

export function nodeIcon(kind: string): Component {
  return (ICON_BY_NODE_KIND as Record<string, Component>)[kind] ?? File;
}

export function knowledgeObjectIcon(objectTypeId: string): Component {
  const kind = systemKnowledgeObjectKind(objectTypeId);
  return kind ? ICON_BY_KNOWLEDGE_OBJECT_KIND[kind] : KnowledgeObjectIcon;
}
