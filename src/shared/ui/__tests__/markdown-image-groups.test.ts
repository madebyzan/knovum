import { describe, expect, it } from "vitest";

import { createMarkdownRenderer } from "../markdown-renderer";
import { hydrateContainerImageGroups } from "../rich-image-group-hydrator";

describe("markdown image groups and compare hydration", () => {
  const md = createMarkdownRenderer();

  it("automatically groups consecutive plain images into an auto image-group grid", () => {
    const html = md.render(
      "![One](https://example.com/1.png)\n\n![Two](https://example.com/2.png)\n\n![Three](https://example.com/3.png)",
    );
    expect(html).toContain('data-type="image-group"');
    expect(html).toContain('data-layout="auto"');
    expect(html).toContain('data-count="3"');
    expect(html).toContain("--image-group-cols:3");
  });

  it("keeps a single standalone image untouched", () => {
    const html = md.render("![Solo](https://example.com/solo.png)");
    expect(html).not.toContain('data-type="image-group"');
    expect(html).toContain("<img");
  });

  it("renders :::gallery{layout=compare|cards|masonry} directives with semantic markup", () => {
    const compareHtml = md.render(
      ':::gallery{layout="compare"}\n![Before](https://example.com/a.png)\n\n![After](https://example.com/b.png)\n:::',
    );
    expect(compareHtml).toContain('data-layout="compare"');
    expect(compareHtml).toContain('data-image-compare="true"');
    expect(compareHtml).toContain("Before");
    expect(compareHtml).toContain("After");

    const cardsHtml = md.render(
      ':::gallery{layout="cards"}\n![Fast | Under 5ms](https://example.com/a.png)\n\n![Safe | Local-first](https://example.com/b.png)\n:::',
    );
    expect(cardsHtml).toContain('data-layout="cards"');
    expect(cardsHtml).toContain("ui-image-group-card-title");
    expect(cardsHtml).toContain("Under 5ms");

    const editorialHtml = md.render(
      ':::gallery{layout="media-left"}\n![Architecture | Image beside explanation](https://example.com/a.png)\n:::',
    );
    expect(editorialHtml).toContain('data-layout="media-left"');
    expect(editorialHtml).toContain("ui-image-group-card-title");
    expect(editorialHtml).toContain("Image beside explanation");

    const splitHtml = md.render(
      ':::split{side="right" ratio="52" align="center"}\n![Diagram](https://example.com/d.png)\n\n### Editorial Heading\n\nRich **Markdown** body beside the image.\n:::',
    );
    expect(splitHtml).toContain('data-type="editorial-split"');
    expect(splitHtml).toContain('data-side="right"');
    expect(splitHtml).toContain('data-align="center"');
    expect(splitHtml).toContain("--split-ratio:52%");
    expect(splitHtml).toContain("<h3>Editorial Heading</h3>");
    expect(splitHtml).toContain("<strong>Markdown</strong>");

    const galleryFromRichAlt = md.render(
      ':::gallery{layout="gallery"}\n![Title | Line 1<br>Line 2](https://example.com/a.png)\n\n![Plain](https://example.com/b.png)\n:::',
    );
    expect(galleryFromRichAlt).toContain("Title — Line 1 Line 2");
    expect(galleryFromRichAlt).not.toContain("&lt;br&gt;");
  });

  it("hydrates compare slider keyboard controls inside a container", () => {
    const container = document.createElement("div");
    container.innerHTML = md.render(
      ':::gallery{layout="compare"}\n![Before](https://example.com/a.png)\n\n![After](https://example.com/b.png)\n:::',
    );
    hydrateContainerImageGroups(container);
    const stage = container.querySelector<HTMLElement>('[data-image-compare="true"]');
    expect(stage).not.toBeNull();
    stage!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(stage!.getAttribute("aria-valuenow")).toBe("55");
  });
});
