import { describe, expect, it } from "vitest";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { detectNodeSourceLanguage, isTranslatableNode, suggestTargetLanguage } from "../translatable-node";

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

describe("translatable-node classification and language ordering", () => {
  it("classifies document and prose nodes as translatable while excluding media", () => {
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
    const knowledgeObject = makeNode({
      kind: "object",
      title: "Claim-1",
      objectTypeId: "claim",
      status: "accepted",
      summary: "Structured graph entity",
      properties: {},
    });

    expect(isTranslatableNode(md)).toBe(true);
    expect(isTranslatableNode(note)).toBe(true);
    expect(isTranslatableNode(pdf)).toBe(true);
    expect(isTranslatableNode(image)).toBe(false);
    expect(isTranslatableNode(knowledgeObject)).toBe(false);
  });

  it("detects script language and prioritizes a distinct target language first", () => {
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
});
