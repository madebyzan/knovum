import { describe, expect, it } from "vitest";

import {
  findCitationTrigger,
  KNOVUM_CITATION_LINK_PREFIX,
  parseCitationLinkIndex,
  sanitizeCitationLinkElements,
} from "../../../../model/knowledge/citation-trigger";

describe("citation-trigger", () => {
  it("resolves both Markdown data-citation-index pills and PDF/DOCX internal citation links", () => {
    const container = document.createElement("div");
    container.innerHTML = `
      <button data-citation-index="2"><span>2</span></button>
      <a href="${KNOVUM_CITATION_LINK_PREFIX}7" title="${KNOVUM_CITATION_LINK_PREFIX}7"><span>7</span></a>
      <a href="https://example.com/cite/3">3</a>
    `;

    const mdChild = container.querySelector("button span");
    expect(findCitationTrigger(mdChild)?.index).toBe(2);

    const linkChild = container.querySelector(`a[href="${KNOVUM_CITATION_LINK_PREFIX}7"] span`);
    expect(findCitationTrigger(linkChild)?.index).toBe(7);

    const externalLink = container.querySelector('a[href="https://example.com/cite/3"]');
    expect(findCitationTrigger(externalLink)).toBeUndefined();
    expect(parseCitationLinkIndex(`${KNOVUM_CITATION_LINK_PREFIX}0`)).toBeUndefined();
    expect(parseCitationLinkIndex(`${KNOVUM_CITATION_LINK_PREFIX}abc`)).toBeUndefined();

    sanitizeCitationLinkElements(container);
    const citationLink = container.querySelector(`a[href="${KNOVUM_CITATION_LINK_PREFIX}7"]`);
    expect(citationLink?.hasAttribute("title")).toBe(false);
    expect(citationLink?.hasAttribute("data-reader-ignore-selection")).toBe(true);
  });
});
