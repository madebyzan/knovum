export const spaceDynamicLocaleKeyGroups = [
  {
    prefix: "spaces.importExport.export.formats.",
    owner: "features/spaces/assets",
    reason: "Export file format identifiers select the format label presented by the exporter.",
  },
  {
    prefix: "spaces.runs.states.",
    owner: "features/spaces/runs",
    reason: "Run state values select the localized state label.",
  },
  {
    prefix: "spaces.nodeTypes.",
    owner: "features/spaces",
    reason: "Canvas and resource node kinds arrive as serialized runtime values.",
  },
  {
    prefix: "spaces.processing.enrichmentJobType.",
    owner: "features/spaces/enrichment",
    reason: "Enrichment job type values select the localized task category.",
  },
  {
    prefix: "spaces.processing.jobStatus.",
    owner: "features/spaces/enrichment",
    reason: "Enrichment job status values select their localized status label.",
  },
  {
    prefix: "spaces.richtext.align.",
    owner: "features/spaces/document-editing",
    reason: "The rich-text editor selects alignment labels by the current alignment value.",
  },
  {
    prefix: "spaces.richtext.highlightColor.",
    owner: "features/spaces/document-editing",
    reason: "Rich-text highlight color identifiers select palette labels.",
  },
] as const;
