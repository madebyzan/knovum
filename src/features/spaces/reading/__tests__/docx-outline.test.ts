// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { extractDocxOutline, type DocxOutlineDocument } from "../docx-outline";

describe("extractDocxOutline", () => {
  it("extracts headings from OOXML outlineLvl, inherited styles, and ignores header/footer and body overrides", () => {
    const doc: DocxOutlineDocument = {
      stylesPart: {
        styles: [
          { id: "1", name: "heading 1", paragraphProps: { outlineLevel: 0 } },
          { id: "CustomSub", name: "Sub Section", basedOn: "1", paragraphProps: { outlineLevel: 1 } },
          { id: "BodyFromHeading", basedOn: "1", paragraphProps: { outlineLevel: 9 } },
          { id: "Normal", name: "Normal" },
        ],
      },
    };
    const host = document.createElement("div");
    host.innerHTML = `
      <section class="knovum-docx">
        <header><p class="knovum-docx_1">Running Header</p></header>
        <article>
          <p class="knovum-docx_1"><span>Overview</span></p>
          <p class="knovum-docx_normal">Body text</p>
          <p class="knovum-docx_bodyfromheading">Explicitly body</p>
          <p class="knovum-docx_customsub">Key   Findings</p>
        </article>
        <footer><p class="knovum-docx_1">Page 1</p></footer>
      </section>
    `;

    const items = extractDocxOutline(host, doc);
    expect(items).toEqual([
      { id: "0", label: "Overview", level: 1 },
      { id: "1", label: "Key Findings", level: 2 },
    ]);
    expect(host.querySelector("[data-docx-outline-id='0']")?.textContent?.trim()).toBe("Overview");
    expect(host.querySelector("[data-docx-outline-id='1']")?.textContent?.trim()).toBe("Key   Findings");
    expect(host.querySelector("header p")?.hasAttribute("data-docx-outline-id")).toBe(false);
    expect(host.querySelector(".knovum-docx_bodyfromheading")?.hasAttribute("data-docx-outline-id")).toBe(
      false,
    );
  });

  it("falls back to heading class names and suppresses single-heading outlines", () => {
    const host = document.createElement("div");
    host.innerHTML = `<p class="knovum-docx_heading1">Only Heading</p>`;
    expect(extractDocxOutline(host)).toEqual([]);
    expect(host.querySelector("[data-docx-outline-id]")).toBeNull();

    host.innerHTML = `
      <p class="knovum-docx_heading1">Introduction</p>
      <p class="knovum-docx_heading2">Details</p>
    `;
    expect(extractDocxOutline(host)).toEqual([
      { id: "0", label: "Introduction", level: 1 },
      { id: "1", label: "Details", level: 2 },
    ]);
  });
});
