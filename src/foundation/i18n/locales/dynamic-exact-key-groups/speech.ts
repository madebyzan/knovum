export const speechExactKeyGroups = [
  {
    owner: "features/spaces/speech",
    reason: "Speech project kinds and voice gender identifiers arrive as runtime enum values and select matching localized labels.",
    keys: [
      "spaces.speech.project.types.audiobook",
      "spaces.speech.project.types.videoDubbing",
      "spaces.speech.voice.gender.female",
      "spaces.speech.voice.gender.male",
    ],
  },
] as const;
