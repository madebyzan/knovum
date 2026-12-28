import { markdownToCleanPlainText } from "../formatting/plain-text";
import type { ParsedCardSlideDraft } from "../formatting/thread-splitter";

export type VisualCardTemplateId = "minimal-paper" | "editorial-bold" | "knowledge-grid" | "dark-slate";

export type VisualCardAspectId = "3:4" | "4:5" | "16:9";

export interface VisualCardTemplate {
  readonly id: VisualCardTemplateId;
  readonly bgTop: string;
  readonly bgBottom: string;
  readonly cardBg: string;
  readonly titleColor: string;
  readonly bodyColor: string;
  readonly mutedColor: string;
  readonly accentColor: string;
  readonly accentSoft: string;
  readonly borderColor: string;
  readonly showGrid: boolean;
}

export const VISUAL_CARD_DIMENSIONS: Record<VisualCardAspectId, { width: number; height: number }> = {
  "3:4": { width: 1080, height: 1440 },
  "4:5": { width: 1080, height: 1350 },
  "16:9": { width: 1600, height: 900 },
};

export const VISUAL_CARD_TEMPLATES: readonly VisualCardTemplate[] = [
  {
    id: "minimal-paper",
    bgTop: "#F6F1E7",
    bgBottom: "#ECE4D5",
    cardBg: "#FAF7F1",
    titleColor: "#1A1816",
    bodyColor: "#3D3832",
    mutedColor: "#8A8176",
    accentColor: "#C84B31",
    accentSoft: "rgba(200, 75, 49, 0.10)",
    borderColor: "#DDD3C2",
    showGrid: false,
  },
  {
    id: "editorial-bold",
    bgTop: "#FBF7F0",
    bgBottom: "#F4ECE0",
    cardBg: "#FFFFFF",
    titleColor: "#121212",
    bodyColor: "#33302C",
    mutedColor: "#78716A",
    accentColor: "#D64527",
    accentSoft: "rgba(214, 69, 39, 0.12)",
    borderColor: "#E5D8C5",
    showGrid: false,
  },
  {
    id: "knowledge-grid",
    bgTop: "#F3F7F5",
    bgBottom: "#EAF2EE",
    cardBg: "rgba(255, 255, 255, 0.88)",
    titleColor: "#102A23",
    bodyColor: "#2C4A42",
    mutedColor: "#638077",
    accentColor: "#156F5B",
    accentSoft: "rgba(21, 111, 91, 0.12)",
    borderColor: "#C8DBD3",
    showGrid: true,
  },
  {
    id: "dark-slate",
    bgTop: "#090B10",
    bgBottom: "#121726",
    cardBg: "rgba(255, 255, 255, 0.048)",
    titleColor: "#F8FAFC",
    bodyColor: "#CBD5E1",
    mutedColor: "#7C8BA1",
    accentColor: "#818CF8",
    accentSoft: "rgba(129, 140, 248, 0.16)",
    borderColor: "rgba(255, 255, 255, 0.11)",
    showGrid: true,
  },
];

export function getVisualCardTemplate(templateId: VisualCardTemplateId): VisualCardTemplate {
  return VISUAL_CARD_TEMPLATES.find((t) => t.id === templateId) ?? VISUAL_CARD_TEMPLATES[0]!;
}

function extractCleanBullets(rawBlock: string, maxItems: number): string[] {
  return markdownToCleanPlainText(rawBlock)
    .split("\n")
    .map((line) => line.replace(/^[-*•\d.)\s]+/u, "").trim())
    .filter((line) => line.length >= 2)
    .slice(0, maxItems);
}

const SECTION_SPLIT_RE = /^(?:##\s+|(?=[一二三四五六七八九十]+、))/gmu;

export function buildInitialCardSlides(
  title: string,
  markdown: string,
  attribution: string,
): ParsedCardSlideDraft[] {
  const sections = markdown
    .split(SECTION_SPLIT_RE)
    .map((block) => block.trim())
    .filter(Boolean);

  const slides: ParsedCardSlideDraft[] = [
    {
      id: "card-1",
      heading: title.trim() || "Knowledge Note",
      bullets: sections[0] ? extractCleanBullets(sections[0], 3) : [],
      footer: attribution,
    },
  ];

  for (let i = 1; i < Math.min(sections.length, 6); i += 1) {
    const [firstLine = "", ...restLines] = sections[i]!.split("\n");
    const heading = markdownToCleanPlainText(firstLine).trim();
    if (!heading) continue;
    slides.push({
      id: `card-${slides.length + 1}`,
      heading,
      bullets: extractCleanBullets(restLines.join("\n"), 4),
      footer: attribution,
    });
  }

  return slides;
}
