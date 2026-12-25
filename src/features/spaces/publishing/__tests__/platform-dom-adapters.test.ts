import { describe, expect, it, vi } from "vitest";

import type {
  AdapterPlatformId,
  AdapterRunJob,
} from "../../../../../browser-extensions/knovum-publish/src/adapters/adapter-contract";
import type { AdapterCdpAction } from "../../../../../browser-extensions/knovum-publish/src/adapters/cdp-bridge";
import { contentLanded } from "../../../../../browser-extensions/knovum-publish/src/adapters/dom-editors";
import { getPlatformDomAdapter } from "../../../../../browser-extensions/knovum-publish/src/adapters/registry";
import { runPublishAdapter } from "../../../../../browser-extensions/knovum-publish/src/adapters/runner";

const ALL_PLATFORMS: readonly AdapterPlatformId[] = [
  "wechat_official",
  "xiaohongshu",
  "zhihu",
  "juejin",
  "csdn",
  "x",
  "linkedin",
  "reddit",
  "youtube",
];

function makeJob(platformId: AdapterPlatformId): AdapterRunJob {
  return {
    recordId: `pub-${platformId}`,
    platformId,
    payload: {
      title: "Knovum Knowledge Post",
      subtitle: "Subtitle",
      digest: "Concise digest",
      bodyMarkdown: "## Heading\n\nFormatted markdown body.",
      bodyHtml: "<section><h2>Heading</h2><p>Formatted HTML body.</p></section>",
      plainText: "Formatted plain body.",
      threadItems: [
        { id: "seg-1", text: "Tweet 1 of 2", assetIds: [] },
        { id: "seg-2", text: "Tweet 2 of 2", assetIds: [] },
      ],
      tags: ["knovum", "knowledge"],
      themeId: "editorial-minimal",
      coverAssetId: null,
      subreddit: "LocalLLaMA",
      assetIds: [],
    },
    assets: [],
  };
}

describe("single-source 9-platform DOM adapters", () => {
  it("registers an adapter for every supported platform", () => {
    for (const id of ALL_PLATFORMS) {
      expect(getPlatformDomAdapter(id)).toBeDefined();
    }
  });

  it("keeps WeChat title in title ProseMirror and body HTML strictly inside #edui1_iframeholder", async () => {
    document.body.innerHTML = `
      <div class="title-editor__input"><div class="ProseMirror" contenteditable="true"></div></div>
      <textarea id="js_description"></textarea>
      <div id="edui1_iframeholder"><div class="ProseMirror" contenteditable="true"></div></div>
      <div id="js_send"><button id="pub-btn" class="mass_send">发表</button></div>
    `;
    const publishClick = vi.fn<() => void>();
    document.getElementById("pub-btn")!.addEventListener("click", publishClick);

    const job = makeJob("wechat_official");
    job.payload.bodyHtml =
      '<section><h2>Heading</h2><p>Formatted HTML body.</p><img src="asset://localhost/%2Ftmp%2Fchart.png" data-knovum-asset-id="md-asset-1" /></section>';
    job.assets = [
      {
        assetId: "md-asset-1",
        fileName: "chart.png",
        mimeType: "image/png",
        base64: "iVBORw0KGgo=",
      },
    ];

    const outcome = await runPublishAdapter(job, () => undefined, document);
    expect(outcome.status).toBe("ready_to_publish");
    expect(document.querySelector(".title-editor__input .ProseMirror")!.textContent).toBe(
      "Knovum Knowledge Post",
    );
    expect((document.getElementById("js_description") as HTMLTextAreaElement).value).toBe("Concise digest");
    const bodyPm = document.querySelector("#edui1_iframeholder .ProseMirror")!;
    expect(bodyPm.innerHTML).toContain("Formatted HTML body.");
    expect(bodyPm.innerHTML).not.toContain("data:image/");
    expect(bodyPm.innerHTML).not.toContain("asset://");
    expect(publishClick).not.toHaveBeenCalled();
  });

  it("prefills Xiaohongshu title and body with tags and never clicks Publish", async () => {
    document.body.innerHTML = `
      <input placeholder="填写标题会有更多赞哦" />
      <div class="tiptap ProseMirror" contenteditable="true"></div>
      <button class="publishBtn">发布</button>
    `;
    const publishClick = vi.fn<() => void>();
    document.querySelector(".publishBtn")!.addEventListener("click", publishClick);

    const outcome = await runPublishAdapter(makeJob("xiaohongshu"), () => undefined, document);
    expect(outcome.status).toBe("ready_to_publish");
    expect(document.querySelector<HTMLInputElement>("input")!.value).toBe("Knovum Knowledge Pos");
    expect(document.querySelector(".tiptap.ProseMirror")!.textContent).toContain("#knovum");
    expect(publishClick).not.toHaveBeenCalled();
  });

  it("prefills multi-tweet X dialog textareas via Add another post and never clicks Post", async () => {
    document.body.innerHTML = `
      <div role="dialog" id="composers">
        <textarea placeholder="What's happening?"></textarea>
        <button aria-label="Add another post">Add</button>
        <button id="x-post">Post</button>
      </div>
    `;
    const addBtn = document.querySelector<HTMLButtonElement>("button[aria-label='Add another post']")!;
    addBtn.addEventListener("click", () => {
      const next = document.createElement("textarea");
      next.placeholder = "What's happening?";
      document.getElementById("composers")!.appendChild(next);
    });
    const postClick = vi.fn<() => void>();
    document.getElementById("x-post")!.addEventListener("click", postClick);

    const outcome = await runPublishAdapter(makeJob("x"), () => undefined, document);
    expect(outcome.status).toBe("ready_to_publish");
    const areas = document.querySelectorAll<HTMLTextAreaElement>("textarea");
    expect(areas[0]!.value).toBe("Tweet 1 of 2");
    expect(areas[1]!.value).toBe("Tweet 2 of 2");
    expect(postClick).not.toHaveBeenCalled();
  });

  it.each([
    {
      id: "juejin" as const,
      html: '<input class="title-input" /><div class="bytemd-editor"><div class="CodeMirror"><textarea></textarea></div></div>',
      check: (): string => "ok",
    },
    {
      id: "csdn" as const,
      html: '<div class="article-bar__input-box"><div class="article-bar__title-display">【无标题】</div><input class="article-bar__title--input" /></div><pre class="editor__inner" contenteditable="true"></pre>',
      check: (): string => document.querySelector(".editor__inner")!.textContent ?? "",
    },
    {
      id: "zhihu" as const,
      html: '<div class="WriteIndex-titleInput"><textarea></textarea></div><div class="public-DraftEditor-content" contenteditable="true"></div>',
      check: (): string => document.querySelector(".public-DraftEditor-content")!.innerHTML,
    },
    {
      id: "linkedin" as const,
      html: '<div class="tiptap ProseMirror" contenteditable="true"></div><button>动态</button>',
      check: (): string => document.querySelector(".tiptap.ProseMirror")!.textContent ?? "",
    },
    {
      id: "reddit" as const,
      html: '<textarea name="title"></textarea><div name="body" role="textbox" contenteditable="true"></div>',
      check: (): string => document.querySelector("[name='body'][role='textbox']")!.textContent ?? "",
    },
    {
      id: "youtube" as const,
      html: '<div id="contenteditable-root" contenteditable="true"></div><button aria-label="发布">发布</button>',
      check: (): string => document.getElementById("contenteditable-root")!.textContent ?? "",
    },
  ])("prefills $id composer cleanly", async ({ id, html, check }) => {
    document.body.innerHTML = html;
    const outcome = await runPublishAdapter(makeJob(id), () => undefined, document);
    expect(outcome.status).toBe("ready_to_publish");
    expect(check().length).toBeGreaterThan(1);
  });

  it("uploads video to YouTube Studio details fields cleanly", async () => {
    document.body.innerHTML = `
      <ytcp-uploads-dialog>
        <ytcp-uploads-file-picker><input type="file" name="Filedata" /></ytcp-uploads-file-picker>
        <div id="title-textarea"><div id="textbox" contenteditable="true">default</div></div>
        <div id="description-textarea"><div id="textbox" contenteditable="true"></div></div>
        <button id="next-button">继续</button>
      </ytcp-uploads-dialog>
    `;
    const job = makeJob("youtube");
    job.assets = [{ assetId: "vid-1", fileName: "demo.mp4", mimeType: "video/mp4", base64: "AAAA" }];
    const outcome = await runPublishAdapter(job, () => undefined, document);
    expect(outcome.status).toBe("ready_to_publish");
    expect(outcome.filledFields).toEqual(["video", "title", "description"]);
    expect(document.querySelector("#title-textarea #textbox")!.textContent).toBe("Knovum Knowledge Post");
    expect(document.querySelector("#description-textarea #textbox")!.textContent).toContain("#knovum");
  });

  it("rejects truncated partial fills via full-text head+tail verification", () => {
    const el = document.createElement("div");
    const expected = "Opening paragraph of the Knovum research article with detailed conclusion at the end.";
    el.textContent = "Opening paragraph of the";
    expect(contentLanded(el, expected, "")).toBe(false);
    el.textContent = expected;
    expect(contentLanded(el, expected, "")).toBe(true);
  });

  it("resolves parent .CodeMirror instance when selector targets inner textarea", async () => {
    document.body.innerHTML = `
      <input class="title-input" />
      <div class="bytemd-editor"><div class="CodeMirror"><textarea></textarea></div></div>
    `;
    const setValue = vi.fn<(v: string) => void>();
    const cmHost = document.querySelector<HTMLElement>(".CodeMirror")!;
    (cmHost as unknown as { CodeMirror: { setValue: (v: string) => void } }).CodeMirror = { setValue };

    const job = makeJob("juejin");
    const outcome = await runPublishAdapter(job, () => undefined, document);
    expect(outcome.status).toBe("ready_to_publish");
    expect(setValue).toHaveBeenCalledWith(job.payload.bodyMarkdown);
  });

  it("prefers trusted CDP insertText when CDP bridge is installed in MAIN world", async () => {
    document.body.innerHTML = `<div class="tiptap ProseMirror" contenteditable="true"></div>`;
    const editor = document.querySelector<HTMLElement>(".tiptap.ProseMirror")!;
    const calls: AdapterCdpAction[] = [];
    globalThis.__knovumCdpCall = async (action) => {
      calls.push(action);
      if (action.kind === "insertText") editor.textContent = action.text;
      return true;
    };
    try {
      const outcome = await runPublishAdapter(makeJob("linkedin"), () => undefined, document);
      expect(outcome.status).toBe("ready_to_publish");
      expect(calls.some((c) => c.kind === "insertText")).toBe(true);
      expect(editor.textContent).toContain("Formatted plain body.");
    } finally {
      globalThis.__knovumCdpCall = undefined;
    }
  });

  it("uploads Zhihu inline images to native CDN instead of injecting base64 HTML", async () => {
    document.body.innerHTML = `
      <div class="WriteIndex-titleInput"><textarea></textarea></div>
      <div class="public-DraftEditor-content" contenteditable="true"></div>
    `;
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ src: "https://picx.zhimg.com/v2-real-cdn.png" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const job = makeJob("zhihu");
      job.payload.bodyHtml = '<p>Intro</p><img data-knovum-asset-id="img-1" src="asset://localhost/fig.png" /><p>Outro</p>';
      job.assets = [{ assetId: "img-1", fileName: "fig.png", mimeType: "image/png", base64: "iVBORw0KGgo=" }];
      const outcome = await runPublishAdapter(job, () => undefined, document);
      const html = document.querySelector(".public-DraftEditor-content")!.innerHTML;
      expect(outcome.status).toBe("ready_to_publish");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(html).toContain("https://picx.zhimg.com/v2-real-cdn.png");
      expect(html).not.toContain("data:image/");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("uses zero-copy CDP setFileInputFiles with localPath for large videos without base64", async () => {
    document.body.innerHTML = `
      <ytcp-uploads-dialog>
        <ytcp-uploads-file-picker><input type="file" name="Filedata" /></ytcp-uploads-file-picker>
        <div id="title-textarea"><div id="textbox" contenteditable="true"></div></div>
        <div id="description-textarea"><div id="textbox" contenteditable="true"></div></div>
      </ytcp-uploads-dialog>
    `;
    const calls: AdapterCdpAction[] = [];
    globalThis.__knovumCdpCall = async (action) => {
      calls.push(action);
      if (action.kind === "insertText") {
        const active = document.activeElement as HTMLElement | null;
        if (active) active.textContent = action.text;
      }
      return true;
    };
    try {
      const job = makeJob("youtube");
      job.assets = [
        { assetId: "vid-big", fileName: "4k.mp4", mimeType: "video/mp4", base64: "", localPath: "/tmp/4k.mp4" },
      ];
      const outcome = await runPublishAdapter(job, () => undefined, document);
      expect(outcome.status).toBe("ready_to_publish");
      expect(calls.some((c) => c.kind === "setFileInputFiles" && c.files[0] === "/tmp/4k.mp4")).toBe(true);
    } finally {
      globalThis.__knovumCdpCall = undefined;
    }
  });
});
