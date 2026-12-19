import type { LocalModelId } from "../../../../shared/contracts/generated/ai/LocalModelId";
import type { CreateSpeechProjectRequest } from "../../../../shared/contracts/generated/spaces/CreateSpeechProjectRequest";
import type { ProjectOutputConfig } from "../../../../shared/contracts/generated/spaces/ProjectOutputConfig";
import type { SpeechMediaSource } from "../../../../shared/contracts/generated/spaces/SpeechMediaSource";
import type { StrictOmit } from "../../../../shared/contracts/strict-omit";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { NodeSpeechProjectType } from "./node-speech";

export function speechProjectInput(
  node: SpaceCanvasNode,
  projectType: NodeSpeechProjectType,
  video?: SpeechMediaSource,
  separationModel?: LocalModelId,
):
  | (StrictOmit<CreateSpeechProjectRequest, "spaceId" | "sourceNodeId"> & {
      outputConfig: ProjectOutputConfig;
    })
  | undefined {
  const title = [...node.data.title.trim()].slice(0, 200).join("");
  if (projectType === "short_dubbing")
    return { title, projectType, outputConfig: { format: "wav", wavPrecision: "pcm16" } };
  if (projectType === "video_dubbing") {
    if (!video || !separationModel) return;
    return {
      title,
      projectType,
      outputConfig: {
        format: "mp4",
        video,
        background: { ...video },
        backgroundSeparation: null,
        voiceGainDb: 0,
        backgroundGainDb: 0,
        translation: null,
        preserveOriginalOutsideDialogue: false,
        sourceDialogueIntervals: [],
        retainOriginalTrack: false,
        autoBackgroundSeparationModel: separationModel,
      },
    };
  }
  return {
    title,
    projectType,
    outputConfig: {
      format: "m4b",
      sampleRate: 48_000,
      loudnessLufs: -20,
      truePeakDb: -2,
      paragraphPauseMs: 250,
      chapterPauseMs: 1000,
      wavPrecision: "pcm16",
      metadata: { title, author: "", narrator: "", cover: null },
      chapters: [],
      roles: [],
    },
  };
}
