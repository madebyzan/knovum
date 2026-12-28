import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";

interface PlatformBrandSvgLayer {
  readonly kind: "path" | "rect" | "circle" | "text";
  readonly fill: string;
  readonly monoFill?: string;
  readonly d?: string;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly rx?: number;
  readonly cx?: number;
  readonly cy?: number;
  readonly r?: number;
  readonly text?: string;
  readonly fontSize?: number;
  readonly fontWeight?: number;
  readonly letterSpacing?: string;
}

export interface PlatformBrandMark {
  readonly color: string;
  readonly layers: readonly PlatformBrandSvgLayer[];
}

export const PLATFORM_BRAND_MARKS: Record<SocialPlatformId, PlatformBrandMark> = {
  wechat_official: {
    color: "#07C160",
    layers: [
      {
        kind: "path",
        fill: "#07C160",
        monoFill: "currentColor",
        d: "M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18z",
      },
      {
        kind: "path",
        fill: "#07C160",
        monoFill: "currentColor",
        d: "M15.309 8.758c-3.954 0-7.159 2.711-7.159 6.054 0 3.344 3.205 6.055 7.159 6.055.852 0 1.671-.133 2.43-.363a.714.714 0 0 1 .595.08l1.576.923a.27.27 0 0 0 .139.045.242.242 0 0 0 .24-.244c0-.06-.024-.118-.04-.176l-.323-1.226a.489.489 0 0 1 .176-.55C22.999 18.299 24 16.652 24 14.812c0-3.343-3.205-6.054-8.691-6.054zm-2.37 3.214a.973.973 0 0 1 .963.977.97.97 0 0 1-.963.976.97.97 0 0 1-.963-.976c0-.54.432-.977.963-.977zm4.74 0a.973.973 0 0 1 .963.977.97.97 0 0 1-.963.976.97.97 0 0 1-.963-.976c0-.54.432-.977.963-.977z",
      },
    ],
  },
  zhihu: {
    color: "#056DE8",
    layers: [
      { kind: "rect", x: 0, y: 0, width: 24, height: 24, rx: 5.5, fill: "#056DE8", monoFill: "currentColor" },
      {
        kind: "text",
        x: 12,
        y: 16.8,
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
        text: "知",
        fontSize: 13.5,
        fontWeight: 700,
      },
    ],
  },
  xiaohongshu: {
    color: "#FF2442",
    layers: [
      { kind: "rect", x: 0, y: 0, width: 24, height: 24, rx: 5.5, fill: "#FF2442", monoFill: "currentColor" },
      {
        kind: "text",
        x: 12,
        y: 14.7,
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
        text: "小红书",
        fontSize: 6.8,
        fontWeight: 800,
        letterSpacing: "-0.2px",
      },
    ],
  },
  csdn: {
    color: "#FC5531",
    layers: [
      { kind: "rect", x: 0, y: 0, width: 24, height: 24, rx: 5.5, fill: "#FC5531", monoFill: "currentColor" },
      {
        kind: "path",
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
        d: "M16.94 8.63c-1.1-.88-2.67-1.38-4.5-1.38-3.57 0-6.19 2.02-6.19 4.75s2.62 4.75 6.19 4.75c1.85 0 3.43-.51 4.53-1.42l-1.57-1.93c-.71.56-1.7.88-2.9.88-2.06 0-3.44-1.01-3.44-2.28s1.38-2.28 3.44-2.28c1.19 0 2.17.31 2.88.86l1.56-1.95z",
      },
    ],
  },
  x: {
    color: "currentColor",
    layers: [
      {
        kind: "path",
        fill: "currentColor",
        monoFill: "currentColor",
        d: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z",
      },
    ],
  },
  youtube: {
    color: "#FF0000",
    layers: [
      {
        kind: "path",
        fill: "#FF0000",
        monoFill: "currentColor",
        d: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z",
      },
      {
        kind: "path",
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
        d: "M9.545 15.568V8.432L15.818 12l-6.273 3.568z",
      },
    ],
  },
  linkedin: {
    color: "#0A66C2",
    layers: [
      {
        kind: "path",
        fill: "#0A66C2",
        monoFill: "currentColor",
        d: "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z",
      },
    ],
  },
  reddit: {
    color: "#FF4500",
    layers: [
      { kind: "circle", cx: 12, cy: 12, r: 12, fill: "#FF4500", monoFill: "currentColor" },
      {
        kind: "path",
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
        d: "M18.67 12.14a1.48 1.48 0 0 0-2.51-1.06 7.36 7.36 0 0 0-3.79-1.15l.65-3.05 2.12.45a1.08 1.08 0 1 0 .14-.67l-2.37-.5a.34.34 0 0 0-.4.26l-.72 3.41a7.4 7.4 0 0 0-3.84 1.15 1.48 1.48 0 1 0-1.63 2.43c-.03.2-.04.4-.04.6 0 2.66 3.09 4.82 6.91 4.82s6.91-2.16 6.91-4.82c0-.2-.01-.39-.04-.59a1.47 1.47 0 0 0 .6-1.22zM9.2 13.78a1.08 1.08 0 1 1 2.16 0 1.08 1.08 0 0 1-2.16 0zm5.84 2.86c-.74.74-2.16.8-2.54.8s-1.8-.06-2.54-.8a.34.34 0 0 1 .48-.48c.46.46 1.45.62 2.06.62s1.6-.16 2.06-.62a.34.34 0 1 1 .48.48zm-.2-1.78a1.08 1.08 0 1 1 0-2.16 1.08 1.08 0 0 1 0 2.16z",
      },
    ],
  },
  juejin: {
    color: "#1E80FF",
    layers: [
      {
        kind: "path",
        fill: "#1E80FF",
        monoFill: "currentColor",
        d: "M12 14.316l7.454-5.88-2.022-1.625L12 11.1l-.004.003-5.432-4.288-2.02 1.624 7.452 5.88zm0-7.247l2.89-2.298L12 2.453 9.11 4.77 12 7.07zm0 11.453l-7.454-5.88-2.022 1.625L12 21.747l9.476-7.48-2.022-1.625L12 18.522z",
      },
    ],
  },
  bilibili: {
    color: "#00A1D6",
    layers: [
      {
        kind: "rect",
        x: 1,
        y: 4.5,
        width: 22,
        height: 16.5,
        rx: 4,
        fill: "#00A1D6",
        monoFill: "currentColor",
      },
      {
        kind: "path",
        fill: "#00A1D6",
        monoFill: "currentColor",
        d: "M7.4 2.2a1 1 0 0 1 1.4 0l2.1 2.1H7.9L6 2.9a1 1 0 0 1 1.4-.7zm9.2 0a1 1 0 0 1 1.4.7l-1.9 1.4h-3l2.1-2.1a1 1 0 0 1 1.4 0z",
      },
      {
        kind: "rect",
        x: 6.5,
        y: 10.5,
        width: 2.5,
        height: 4.2,
        rx: 1.2,
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
      },
      {
        kind: "rect",
        x: 15,
        y: 10.5,
        width: 2.5,
        height: 4.2,
        rx: 1.2,
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
      },
    ],
  },
  douyin: {
    color: "#111111",
    layers: [
      { kind: "rect", x: 0, y: 0, width: 24, height: 24, rx: 5.5, fill: "#111111", monoFill: "currentColor" },
      {
        kind: "path",
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
        d: "M15.4 5.2c.6 1.5 1.8 2.5 3.3 2.8v2.4c-1.3-.1-2.4-.5-3.3-1.2v5.4a4.5 4.5 0 1 1-4.5-4.5c.3 0 .6 0 .9.1v2.5a2 2 0 1 0 1.2 1.9V5.2h2.4z",
      },
    ],
  },
  wechat_channels: {
    color: "#FA9D3B",
    layers: [
      { kind: "circle", cx: 12, cy: 12, r: 11, fill: "#FA9D3B", monoFill: "currentColor" },
      {
        kind: "path",
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
        d: "M8.8 7.6c-.8 0-1.4.6-1.4 1.4v6c0 .8.6 1.4 1.4 1.4.3 0 .6-.1.9-.3l5.5-3a1.4 1.4 0 0 0 0-2.4l-5.5-3a1.6 1.6 0 0 0-.9-.1z",
      },
    ],
  },
  instagram: {
    color: "#E4405F",
    layers: [
      { kind: "rect", x: 1, y: 1, width: 22, height: 22, rx: 6, fill: "#E4405F", monoFill: "currentColor" },
      { kind: "circle", cx: 12, cy: 12, r: 4.5, fill: "#FFFFFF", monoFill: "var(--color-surface-inverse)" },
      { kind: "circle", cx: 12, cy: 12, r: 2.6, fill: "#E4405F", monoFill: "currentColor" },
      {
        kind: "circle",
        cx: 17.5,
        cy: 6.5,
        r: 1.3,
        fill: "#FFFFFF",
        monoFill: "var(--color-surface-inverse)",
      },
    ],
  },
};
