import { markdownToCleanPlainText } from "../formatting/rich-html";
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
    bgTop: "#F8F7F4",
    bgBottom: "#EFECE6",
    cardBg: "#FFFFFF",
    titleColor: "#1F2024",
    bodyColor: "#3A3C42",
    mutedColor: "#757882",
    accentColor: "#2563EB",
    accentSoft: "#EDF3FE",
    borderColor: "#E4E1DA",
    showGrid: false,
  },
  {
    id: "editorial-bold",
    bgTop: "#FFF7ED",
    bgBottom: "#FFEDD5",
    cardBg: "#FFFFFF",
    titleColor: "#1C1917",
    bodyColor: "#44403C",
    mutedColor: "#78716C",
    accentColor: "#EA580C",
    accentSoft: "#FFF1E6",
    borderColor: "#FED7AA",
    showGrid: false,
  },
  {
    id: "knowledge-grid",
    bgTop: "#F4F7FB",
    bgBottom: "#EBF1F9",
    cardBg: "#FFFFFF",
    titleColor: "#0F172A",
    bodyColor: "#334155",
    mutedColor: "#64748B",
    accentColor: "#0F766E",
    accentSoft: "#CCFBF1",
    borderColor: "#CBD5E1",
    showGrid: true,
  },
  {
    id: "dark-slate",
    bgTop: "#111318",
    bgBottom: "#1B1F2A",
    cardBg: "#1F2430",
    titleColor: "#F8FAFC",
    bodyColor: "#CBD5E1",
    mutedColor: "#94A3B8",
    accentColor: "#60A5FA",
    accentSoft: "#1E3A5F",
    borderColor: "#334155",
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

export function buildInitialCardSlides(
  title: string,
  markdown: string,
  attribution: string,
): ParsedCardSlideDraft[] {
  const sections = markdown
    .split(/^##\s+/gmu)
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
