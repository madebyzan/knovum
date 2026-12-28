import { compact } from "es-toolkit";
import type { Component } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import { spaceNodePreviewSource } from "../../../assets/node-preview-source";
import { knowledgeObjectIcon, nodeIcon } from "../../../canvas/host/presentation/node-icon";
import { systemKnowledgeObjectKind } from "../../../model/knowledge/object-types";
import { mediaProviderDisplayName } from "../../../model/media/provider-display-name";
import { describeSpaceNode } from "../../../model/nodes/node-description";
import type { SpaceNodeKind, SpaceNodePayload } from "../../../model/nodes/node-payload";

export interface CanvasNodeOverlayPresentation {
  icon: Component;
  title: string;
  subtitle?: string;
  body: string;
  previewSource: string;
  mediaSource: string;
  mediaKind?: "audio" | "video";
  mono: boolean;
}

export function spaceCanvasNodePresentation(data: SpaceNodePayload): CanvasNodeOverlayPresentation {
  const subtitle = nodeSubtitle(data);
  const isMedia = data.kind === "video" || data.kind === "audio";
  return {
    icon: data.kind === "object" ? knowledgeObjectIcon(data.objectTypeId) : nodeIcon(data.kind),
    title: data.title.trim() || LABEL_BY_NODE_KIND[data.kind],
    ...(subtitle ? { subtitle } : {}),
    body: describeSpaceNode(data) ?? "",
    previewSource: spaceNodePreviewSource(data),
    mediaSource: isMedia && data.sourceRevision ? data.assetPath : "",
    ...(isMedia ? { mediaKind: data.kind } : {}),
    mono: data.kind === "code",
  };
}

const LABEL_BY_NODE_KIND: Readonly<Record<SpaceNodeKind, string>> = {
  note: "Note",
  text: "Text",
  markdown: "Markdown",
  website: "Website",
  image: "Image",
  video: "Video",
  audio: "Audio",
  file: "File",
  code: "Code",
  credential: "Credential",
  object: "Knowledge object",
  portal: "Portal",
};

function nodeSubtitle(data: SpaceNodePayload) {
  const subtitle = mediaSubtitle(data) ?? fileSubtitle(data) ?? knowledgeSubtitle(data);
  return subtitle === data.title ? undefined : (subtitle ?? LABEL_BY_NODE_KIND[data.kind]);
}

function mediaSubtitle(data: SpaceNodePayload) {
  switch (data.kind) {
    case "website":
      return data.siteName ?? data.url;
    case "image":
      return data.fileName;
    case "video":
      return mediaIdentity(data);
    case "audio":
      return mediaIdentity(data);
    default:
      return undefined;
  }
}

function mediaIdentity(data: Extract<SpaceNodePayload, { kind: "audio" | "video" }>) {
  const identity = compact([
    data.origin?.provider && mediaProviderDisplayName(data.origin.provider),
    data.creator,
  ]).join(" · ");
  return identity || data.fileName;
}

function fileSubtitle(data: SpaceNodePayload) {
  switch (data.kind) {
    case "file":
      return data.entries ? `${data.entries.length} entries` : undefined;
    case "code":
      return data.previewLanguage;
    default:
      return undefined;
  }
}

function knowledgeSubtitle(data: SpaceNodePayload) {
  switch (data.kind) {
    case "credential":
      return data.credentialKind;
    case "object": {
      const systemKind = systemKnowledgeObjectKind(data.objectTypeId);
      if (systemKind) return i18n.global.t(`spaces.knowledgeObjectTypes.${systemKind}`);
      return data.objectTypeId;
    }
    case "portal":
      return data.targetSceneId ? "Linked scene" : "Linked space";
    default:
      return undefined;
  }
}
