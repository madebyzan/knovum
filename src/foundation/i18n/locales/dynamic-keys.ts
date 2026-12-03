/**
 * Runtime-resolved locale key groups.
 *
 * A prefix is an explicit exception to the dead-key check: every message below it is treated as
 * reachable because product code selects the final key from a domain value at runtime. Keep each
 * group narrow, owned by one capability, and explain the runtime value that selects its message.
 * Prefer an exact key map in product code whenever the domain is a finite set that can be listed.
 */
export const DYNAMIC_LOCALE_KEY_GROUPS = [
  {
    prefix: "extensions.bundled.",
    owner: "features/extensions/plugins",
    reason: "A bundled extension manifest supplies the serialized package identifier used to select its name and description.",
  },
  {
    prefix: "extensions.overview.search.",
    owner: "features/extensions",
    reason: "The search input is selected by the active extension catalog category.",
  },
  {
    prefix: "extensions.overview.status.",
    owner: "features/extensions",
    reason: "Extension availability labels are selected from the runtime extension status.",
  },
  {
    prefix: "settings.ai.localModels.capabilities.",
    owner: "features/settings/ai",
    reason: "The model catalog supplies capability identifiers that drive capability labels.",
  },
  {
    prefix: "settings.ai.localModels.groups.",
    owner: "features/settings/ai",
    reason: "Local model catalog entries select their presentation group at runtime.",
  },
  {
    prefix: "settings.ai.localModels.modelDescriptions.",
    owner: "features/settings/ai",
    reason: "The installed model catalog selects descriptions by stable model identifier.",
  },
  {
    prefix: "settings.ai.localModels.categoryLabels.",
    owner: "features/settings/ai",
    reason: "Capability categories are selected from the local model catalog.",
  },
  {
    prefix: "settings.ai.localModels.filters.",
    owner: "features/settings/ai",
    reason: "The selected model filter determines the filter label key.",
  },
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
    prefix: "settings.agents.connections.",
    owner: "features/settings/desktop-agents",
    reason: "The detected desktop Agent connection strategy selects its own setup guidance.",
  },
  {
    prefix: "settings.routing.routes.",
    owner: "features/settings/ai",
    reason: "Routing purposes select route labels and descriptions from the typed purpose catalog.",
  },
  {
    prefix: "settings.objectStorage.validation.",
    owner: "features/settings/object-storage",
    reason: "Object storage validation returns a field-specific validation code.",
  },
  {
    prefix: "shell.commandUnavailable.",
    owner: "shell/commands",
    reason: "Command availability reasons select the corresponding disabled-command explanation.",
  },
  {
    prefix: "spaces.canvas.align.",
    owner: "features/spaces/canvas",
    reason: "Canvas alignment commands select labels from the alignment operation.",
  },
  {
    prefix: "spaces.canvas.distribute.",
    owner: "features/spaces/canvas",
    reason: "Canvas distribution commands select a horizontal or vertical operation label.",
  },
  {
    prefix: "spaces.canvas.noteFills.",
    owner: "features/spaces/canvas",
    reason: "Canvas note fill identifiers are stored as presentation values.",
  },
  {
    prefix: "spaces.canvas.sections.size.presets.",
    owner: "features/spaces/canvas",
    reason: "Section dimensions are selected by a serialized paper or layout preset.",
  },
  {
    prefix: "spaces.canvas.selectionTextColors.",
    owner: "features/spaces/canvas",
    reason: "Canvas selection text colors are selected from the serialized color palette.",
  },
  {
    prefix: "spaces.canvas.textAlignments.",
    owner: "features/spaces/canvas",
    reason: "Canvas text alignment values select the matching alignment label.",
  },
  {
    prefix: "spaces.canvas.textColors.",
    owner: "features/spaces/canvas",
    reason: "Canvas text color identifiers are selected from the serialized color palette.",
  },
  {
    prefix: "spaces.canvas.verticalAlignments.",
    owner: "features/spaces/canvas",
    reason: "Canvas vertical alignment values select the matching alignment label.",
  },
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
  {
    prefix: "spaces.media.imageEditor.adjustGroups.",
    owner: "features/spaces/media",
    reason: "Image adjustment controls select groups from the editor's adjustment catalog.",
  },
  {
    prefix: "spaces.media.imageEditor.adjustments.",
    owner: "features/spaces/media",
    reason: "Image adjustment identifiers select labels from the editor's adjustment catalog.",
  },
  {
    prefix: "spaces.media.imageEditor.angle.modes.",
    owner: "features/spaces/media",
    reason: "The active image-angle adjustment mode selects its label.",
  },
  {
    prefix: "spaces.media.imageEditor.angle.zoomLevels.",
    owner: "features/spaces/media",
    reason: "Image-angle framing zoom values select their localized labels.",
  },
  {
    prefix: "spaces.media.imageEditor.removeObject.modes.",
    owner: "features/spaces/media",
    reason: "Object removal input mode selects the corresponding label.",
  },
  {
    prefix: "spaces.media.videoEditor.captions.templates.",
    owner: "features/spaces/media",
    reason: "Caption template identifiers select their presentation labels.",
  },
  {
    prefix: "spaces.media.videoEditor.text.alignments.",
    owner: "features/spaces/media",
    reason: "Video text alignment values select the matching label.",
  },
  {
    prefix: "spaces.media.videoEditor.text.presets.",
    owner: "features/spaces/media",
    reason: "Video text preset identifiers select their presentation labels.",
  },
  {
    prefix: "spaces.media.videoEditor.transitions.kinds.",
    owner: "features/spaces/media",
    reason: "Video transition type identifiers select the corresponding transition label.",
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
    prefix: "spaces.media.recording.problems.",
    owner: "features/spaces/media",
    reason: "Recording failure codes select the actionable problem explanation.",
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
  {
    prefix: "spaces.speech.signal.issues.",
    owner: "features/spaces/speech",
    reason: "Speech signal inspection returns stable issue codes used to select explanations.",
  },
] as const;

/** Exact runtime-resolved keys that cannot be represented by a narrow message-group prefix. */
export const DYNAMIC_LOCALE_KEYS = [
  "spaces.media.imageEditor.crop.original",
  "spaces.media.imageEditor.crop.square",
  "spaces.media.imageEditor.crop.story",
  "spaces.media.imageEditor.crop.portrait",
  "spaces.media.imageEditor.crop.landscape",
  "extensions.overview.apps",
  "extensions.endpoint.configuration.headers",
  "extensions.endpoint.configuration.environment",
  "extensions.endpoint.configuration.addHeader",
  "extensions.endpoint.configuration.addVariable",
  "settings.ai.localModels.configuredModel",
  "settings.ai.localModels.fixedModel",
  "settings.backup.receipt.backup.success",
  "settings.backup.receipt.backup.failed",
  "settings.backup.receipt.restore.success",
  "settings.backup.receipt.restore.failed",
  "settings.ai.localModels.download",
  "settings.ai.localModels.redownload",
  "settings.ai.localModels.ready",
  "settings.ai.localModels.invalid",
  "settings.ai.localModels.notInstalled",
  "settings.ai.localModels.selected",
  "settings.ai.localModels.selectedVoiceModel",
  "spaces.media.player.transcribe",
  "spaces.media.player.retranscribe",
  "spaces.media.player.transcribing",
  "spaces.speech.project.types.audiobook",
  "spaces.speech.project.types.videoDubbing",
  "spaces.speech.voice.gender.female",
  "spaces.speech.voice.gender.male",
  "spaces.media.import.downloading",
  "spaces.media.import.finalizing",
  "spaces.media.import.preparing",
  "spaces.media.import.resolving",
  "spaces.media.videoEditor.render.stages.preparingVideoEdit",
  "spaces.media.videoEditor.render.stages.renderingVideoEdit",
  "spaces.media.videoEditor.render.stages.savingResource",
] as const;
