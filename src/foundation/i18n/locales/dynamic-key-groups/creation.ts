export const creationDynamicLocaleKeyGroups = [
  {
    prefix: "spaces.creation.actions.",
    owner: "features/spaces/derivation",
    reason: "Creation action identifiers select the localized operation name shown in task and action surfaces.",
  },
  {
    prefix: "spaces.creation.generator.kinds.",
    owner: "features/spaces/derivation",
    reason: "The selected generator output kind determines its localized name.",
  },
  {
    prefix: "spaces.creation.generator.outputFormats.",
    owner: "features/spaces/derivation",
    reason: "Generator output format identifiers select their localized format labels.",
  },
  {
    prefix: "spaces.creation.generator.placeholder.",
    owner: "features/spaces/derivation",
    reason: "The selected output kind chooses the corresponding prompt placeholder.",
  },
  {
    prefix: "spaces.creation.generator.task.",
    owner: "features/spaces/derivation",
    reason: "The generated artifact kind selects the task title.",
  },
  {
    prefix: "spaces.creation.stages.",
    owner: "features/spaces/derivation",
    reason: "Background creation progress events select stage labels by their runtime stage identifier.",
  },
] as const;
