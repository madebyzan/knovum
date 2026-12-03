export const knowledgeDynamicLocaleKeyGroups = [
  {
    prefix: "spaces.knowledge.fields.kindLabels.",
    owner: "features/spaces/knowledge",
    reason: "Custom knowledge field schemas serialize field kinds and use them to select labels.",
  },
  {
    prefix: "spaces.knowledge.health.issues.",
    owner: "features/spaces/knowledge",
    reason: "Knowledge health checks return stable issue codes used to select explanations.",
  },
  {
    prefix: "spaces.knowledge.history.events.",
    owner: "features/spaces/knowledge",
    reason: "Knowledge history records serialize event kinds used for timeline labels.",
  },
  {
    prefix: "spaces.knowledge.relations.colors.",
    owner: "features/spaces/knowledge",
    reason: "Knowledge relation colors are serialized values used by the relation editor.",
  },
  {
    prefix: "spaces.knowledge.relations.kinds.",
    owner: "features/spaces/knowledge",
    reason: "Knowledge relation kinds are serialized domain values.",
  },
  {
    prefix: "spaces.knowledge.status.labels.",
    owner: "features/spaces/knowledge",
    reason: "Knowledge object status values select the localized status label.",
  },
  {
    prefix: "spaces.knowledgeObjectTypes.",
    owner: "features/spaces/knowledge",
    reason: "Knowledge object type identifiers select their localized type label.",
  },
] as const;
