import { describe, expect, it } from "vitest";

import type { AiModelSettings } from "../../../../foundation/ai/schema/model-settings";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import {
  classifyTranslationTargetPrivacy,
  detectNodeSourceLanguage,
  isTranslatableNode,
  suggestTargetLanguage,
  supportsInPlaceTranslationReplace,
} from "../translatable-node";

function makeNode(data: SpaceCanvasNode["data"]): SpaceCanvasNode {
  return {
    id: "n-1",
    type: data.kind,
    position: { x: 0, y: 0 },
    initialPosition: { x: 0, y: 0 },
    width: 300,
    height: 200,
    data,
  } as unknown as SpaceCanvasNode;
}

describe("translatable-node classification and privacy disclosure", () => {
  it("classifies document/prose nodes as translatable and limits in-place replacement to editable text", () => {
    const md = makeNode({ kind: "markdown", title: "Spec", text: "Hello world" });
    const note = makeNode({ kind: "note", title: "Note", plainText: "Body", tiptapContent: { type: "doc" } });
    const pdf = makeNode({
      kind: "file",
      title: "Paper.pdf",
      fileName: "Paper.pdf",
      assetPath: "/a.pdf",
      extractedText: "Abstract text",
    } as SpaceCanvasNode["data"]);
    const image = makeNode({
      kind: "image",
      title: "Photo",
      fileName: "Photo.png",
      assetPath: "/a.png",
    } as SpaceCanvasNode["data"]);

    expect(isTranslatableNode(md)).toBe(true);
    expect(supportsInPlaceTranslationReplace(md)).toBe(true);
    expect(isTranslatableNode(note)).toBe(true);
    expect(supportsInPlaceTranslationReplace(note)).toBe(true);
    expect(isTranslatableNode(pdf)).toBe(true);
    expect(supportsInPlaceTranslationReplace(pdf)).toBe(false);
    expect(isTranslatableNode(image)).toBe(false);
    expect(supportsInPlaceTranslationReplace(image)).toBe(false);
  });

  it("detects script language and suggests a distinct target language", () => {
    const zh = makeNode({
      kind: "markdown",
      title: "中文",
      text: "这是一个本地优先的桌面知识工作空间，支持结构化引用与翻译。",
    });
    const en = makeNode({
      kind: "markdown",
      title: "English",
      text: "This is a local-first knowledge workspace for research and writing.",
    });

    expect(detectNodeSourceLanguage(zh)).toBe("zh-CN");
    expect(detectNodeSourceLanguage(en)).toBe("en");
    expect(suggestTargetLanguage("zh-CN", "zh-CN")).toBe("en");
    expect(suggestTargetLanguage("en", "zh-CN")).toBe("zh-CN");
    expect(suggestTargetLanguage("en", "en")).toBe("zh-CN");
  });

  it("distinguishes local loopback/Ollama models from cloud API connections", () => {
    const settings = {
      connections: [
        { id: "c-ollama", provider: "ollama", name: "Local Ollama", baseUrl: "http://localhost:11434" },
        {
          id: "c-local-compat",
          provider: "openai-compatible",
          name: "vLLM",
          baseUrl: "http://127.0.0.1:8000/v1",
        },
        { id: "c-cloud", provider: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1" },
      ],
      defaults: {},
    } as unknown as AiModelSettings;

    expect(
      classifyTranslationTargetPrivacy(settings, {
        type: "model",
        connectionId: "c-ollama",
        modelId: "qwen3",
      }).kind,
    ).toBe("local");
    expect(
      classifyTranslationTargetPrivacy(settings, {
        type: "model",
        connectionId: "c-local-compat",
        modelId: "qwen3",
      }).kind,
    ).toBe("local");
    expect(
      classifyTranslationTargetPrivacy(settings, {
        type: "model",
        connectionId: "c-cloud",
        modelId: "gpt-4.1",
      }).kind,
    ).toBe("cloud");
  });
});
