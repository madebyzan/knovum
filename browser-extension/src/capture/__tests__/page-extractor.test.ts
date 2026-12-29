// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { extractPageFromDocument } from "../extract-page-script";

describe("Readability page extractor", () => {
  it("extracts article title, canonical URL, description, and structured sections without nav noise", () => {
    const doc = new DOMParser().parseFromString(
      `<!doctype html>
      <html>
        <head>
          <title>Linear Engineering — Craft &amp; Speed</title>
          <link rel="canonical" href="https://linear.app/blog/craft-and-speed" />
          <meta name="description" content="How small teams ship high-craft software quickly." />
        </head>
        <body>
          <nav><a href="/">Home</a><a href="/pricing">Pricing</a></nav>
          <article>
            <h1>Craft &amp; Speed</h1>
            <p>High-craft software feels effortless because every edge case was thoughtfully resolved before launch.</p>
            <h2>Architecture</h2>
            <p>Using battle-tested libraries keeps maintenance burden low and lets engineers focus on product taste.</p>
            <ul>
              <li><p>Nested paragraph inside list item should only be captured once without duplication.</p></li>
            </ul>
          </article>
          <footer>Copyright 2026</footer>
        </body>
      </html>`,
      "text/html",
    );

    const result = extractPageFromDocument(doc, "Selected insight");
    expect(result.title).toContain("Craft & Speed");
    expect(result.canonicalUrl).toBe("https://linear.app/blog/craft-and-speed");
    expect(result.description).toBe("How small teams ship high-craft software quickly.");
    expect(result.selectionText).toBe("Selected insight");
    expect(result.contentPreview).toContain("High-craft software feels effortless");
    expect(result.contentPreview).not.toContain("Pricing");
    expect(result.sections.length).toBeGreaterThan(0);

    const allSectionText = result.sections.map((s) => s.text).join("\n");
    const occurrences = allSectionText.match(/Nested paragraph inside list item/gu) ?? [];
    expect(occurrences).toHaveLength(1);
  });
});
