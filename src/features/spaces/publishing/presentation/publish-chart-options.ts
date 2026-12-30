import type { ChartConfiguration, Plugin, ScriptableContext, TooltipItem } from "chart.js";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { OverviewDailySeries } from "../publish-analytics";
import { formatCompactMetric } from "../publish-metrics-format";
import { PLATFORM_BRAND_MARKS } from "./platform-brand-marks";

interface ChartPalette {
  fgPrimary: string;
  fgSecondary: string;
  fgTertiary: string;
  divider: string;
  surfaceOverlay: string;
  strokeDefault: string;
  accent: string;
}

const FONT_FAMILY = "system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
let colorProbeCtx: CanvasRenderingContext2D | null | undefined;

function getColorProbeContext(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (colorProbeCtx === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    colorProbeCtx = canvas.getContext("2d", { willReadFrequently: true });
  }
  return colorProbeCtx;
}

function sampleRgb(cssValue: string, fallback: string): readonly [number, number, number, number] | null {
  const ctx = cssValue ? getColorProbeContext() : null;
  if (!ctx) return null;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = fallback;
  ctx.fillStyle = cssValue;
  ctx.fillRect(0, 0, 1, 1);
  const px = ctx.getImageData(0, 0, 1, 1).data;
  return [Number(px[0]), Number(px[1]), Number(px[2]), Number(px[3])];
}

function toRgba(cssValue: string, fallback: string, alphaOverride?: number): string {
  const px = sampleRgb(cssValue, fallback);
  if (!px || !px[3]) return fallback;
  const alpha = alphaOverride ?? px[3] / 255;
  const rgb = `${px[0]}, ${px[1]}, ${px[2]}`;
  return alpha >= 1 ? `rgb(${rgb})` : `rgba(${rgb}, ${alpha.toFixed(3)})`;
}

function readTokenRgba(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return raw ? toRgba(raw, fallback) : fallback;
}

function readChartPalette(): ChartPalette {
  return {
    fgPrimary: readTokenRgba("--color-fg-primary", "rgb(36, 37, 41)"),
    fgSecondary: readTokenRgba("--color-fg-secondary", "rgb(91, 93, 102)"),
    fgTertiary: readTokenRgba("--color-fg-tertiary", "rgb(107, 109, 118)"),
    divider: readTokenRgba("--color-stroke-divider", "rgba(36, 37, 41, 0.08)"),
    surfaceOverlay: readTokenRgba("--color-surface-overlay", "rgb(255, 255, 255)"),
    strokeDefault: readTokenRgba("--color-stroke-default", "rgba(36, 37, 41, 0.1)"),
    accent: readTokenRgba("--color-surface-accent", "rgb(37, 99, 235)"),
  };
}

export function resolvePlatformBrandColor(platformId: SocialPlatformId): string {
  const palette = readChartPalette();
  if (platformId === "x") return palette.fgPrimary;
  const layer = PLATFORM_BRAND_MARKS[platformId].layers[0];
  return layer?.fill && layer.fill !== "currentColor" ? layer.fill : palette.accent;
}

function crosshairPlugin(strokeColor: string): Plugin<"line"> {
  return {
    id: "knovumCrosshair",
    afterDatasetsDraw(chart) {
      const first = chart.tooltip?.getActiveElements()?.[0];
      if (!first) return;
      const { ctx, chartArea } = chart;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.moveTo(first.element.x, chartArea.top);
      ctx.lineTo(first.element.x, chartArea.bottom);
      ctx.stroke();
      ctx.restore();
    },
  };
}

function lineTooltip(palette: ChartPalette, locale: string) {
  return {
    yAlign: "bottom" as const,
    caretPadding: 8,
    backgroundColor: palette.surfaceOverlay,
    titleColor: palette.fgTertiary,
    bodyColor: palette.fgPrimary,
    borderColor: palette.strokeDefault,
    borderWidth: 1,
    cornerRadius: 8,
    padding: { top: 6, bottom: 6, left: 10, right: 10 },
    boxWidth: 6,
    boxHeight: 6,
    boxPadding: 5,
    usePointStyle: true,
    titleFont: { family: FONT_FAMILY, size: 11, weight: 500 as const },
    bodyFont: { family: FONT_FAMILY, size: 12, weight: 500 as const },
    callbacks: {
      label: (ctx: TooltipItem<"line">) =>
        ` ${ctx.dataset.label}: ${formatCompactMetric(Number(ctx.raw ?? 0), locale)}`,
    },
  };
}

function areaGradient(color: string) {
  return (ctx: ScriptableContext<"line">) => {
    const { chartArea, ctx: canvasCtx } = ctx.chart;
    if (!chartArea) return toRgba(color, color, 0.06);
    const grad = canvasCtx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    grad.addColorStop(0, toRgba(color, color, 0.13));
    grad.addColorStop(1, toRgba(color, color, 0));
    return grad;
  };
}

export function buildPlatformTrafficTrendConfig(
  series: OverviewDailySeries,
  labelFor: (platformId: SocialPlatformId) => string,
  locale: string,
): ChartConfiguration<"line"> {
  const palette = readChartPalette();
  const sparse = series.activeDayCount <= 3;

  const datasets = series.platforms.map((item, idx) => {
    const color = resolvePlatformBrandColor(item.platformId);
    return {
      label: labelFor(item.platformId),
      data: [...item.values],
      borderColor: color,
      borderWidth: 1.75,
      tension: 0.36,
      fill: idx === 0,
      backgroundColor: idx === 0 ? areaGradient(color) : "transparent",
      pointRadius: (ctx: ScriptableContext<"line">) => (sparse && Number(ctx.raw) > 0 ? 3.5 : 0),
      pointHoverRadius: 4.5,
      pointBackgroundColor: palette.surfaceOverlay,
      pointBorderColor: color,
      pointBorderWidth: 1.75,
      pointHoverBackgroundColor: color,
      pointHoverBorderColor: palette.surfaceOverlay,
      pointHoverBorderWidth: 2,
    };
  });

  return {
    type: "line",
    data: {
      labels: series.days.map((d) => d.slice(5)),
      datasets,
    },
    plugins: [crosshairPlugin(palette.strokeDefault)],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 200 },
      layout: { padding: { top: 8, right: 10, bottom: 0, left: 0 } },
      interaction: { mode: "index", intersect: false },
      plugins: { tooltip: lineTooltip(palette, locale) },
      scales: {
        x: {
          border: { display: false },
          grid: { display: false },
          ticks: {
            color: palette.fgTertiary,
            font: { family: FONT_FAMILY, size: 10 },
            maxRotation: 0,
            maxTicksLimit: 6,
            padding: 4,
          },
        },
        y: {
          beginAtZero: true,
          suggestedMax: 4,
          border: { display: false },
          grid: { color: palette.divider, tickLength: 0 },
          ticks: {
            color: palette.fgTertiary,
            font: { family: FONT_FAMILY, size: 10 },
            precision: 0,
            maxTicksLimit: 3,
            padding: 10,
            callback: (val) => formatCompactMetric(Number(val), locale),
          },
        },
      },
    },
  };
}
