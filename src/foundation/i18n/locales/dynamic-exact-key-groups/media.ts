export const mediaExactKeyGroups = [
  {
    owner: "features/spaces/media",
    reason: "Image crop presets and media player, import and render states select their labels from runtime media operations.",
    keys: [
      "spaces.media.imageEditor.crop.original",
      "spaces.media.imageEditor.crop.square",
      "spaces.media.imageEditor.crop.story",
      "spaces.media.imageEditor.crop.portrait",
      "spaces.media.imageEditor.crop.landscape",
      "spaces.media.player.transcribe",
      "spaces.media.player.retranscribe",
      "spaces.media.player.transcribing",
      "spaces.media.import.downloading",
      "spaces.media.import.finalizing",
      "spaces.media.import.preparing",
      "spaces.media.import.resolving",
      "spaces.media.videoEditor.render.stages.preparingVideoEdit",
      "spaces.media.videoEditor.render.stages.renderingVideoEdit",
      "spaces.media.videoEditor.render.stages.savingResource",
    ],
  },
] as const;
