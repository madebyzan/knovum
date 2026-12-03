export const speechDynamicLocaleKeyGroups = [
  {
    prefix: "spaces.speech.models.descriptions.",
    owner: "features/spaces/speech",
    reason: "Speech model identifiers select the matching model description at runtime.",
  },
  {
    prefix: "spaces.speech.voice.origins.",
    owner: "features/spaces/speech",
    reason: "Voice provenance is represented by runtime origin values.",
  },
  {
    prefix: "spaces.speech.signal.issues.",
    owner: "features/spaces/speech",
    reason: "Speech signal inspection returns stable issue codes used to select explanations.",
  },
] as const;
