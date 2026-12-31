import { readStorageItem, writeStorageItem } from "../../../../foundation/storage/local-storage";

export type BrowserDevicePresetId = "responsive" | "desktop" | "ipad-air" | "iphone-15-pro" | "iphone-se";

export interface BrowserDevicePreset {
  readonly id: BrowserDevicePresetId;
  readonly label?: string;
  readonly kind: "responsive" | "desktop" | "tablet" | "mobile";
  readonly width?: number;
  readonly height?: number;
  readonly roundedFrame: boolean;
}

const DEVICE_PRESET_STORAGE_KEY = "knovum:publishing:browser:device-preset";

export const BROWSER_DEVICE_PRESETS: readonly BrowserDevicePreset[] = [
  { id: "responsive", kind: "responsive", roundedFrame: false },
  { id: "desktop", label: "Desktop", kind: "desktop", width: 1280, height: 800, roundedFrame: false },
  { id: "ipad-air", label: "iPad Air", kind: "tablet", width: 820, height: 1180, roundedFrame: true },
  {
    id: "iphone-15-pro",
    label: "iPhone 15 Pro",
    kind: "mobile",
    width: 393,
    height: 852,
    roundedFrame: true,
  },
  { id: "iphone-se", label: "iPhone SE", kind: "mobile", width: 375, height: 667, roundedFrame: true },
];

export function getBrowserDevicePreset(presetId: BrowserDevicePresetId): BrowserDevicePreset {
  return BROWSER_DEVICE_PRESETS.find((preset) => preset.id === presetId) ?? BROWSER_DEVICE_PRESETS[0]!;
}

export function readPreferredDevicePresetId(): BrowserDevicePresetId {
  const stored = readStorageItem(DEVICE_PRESET_STORAGE_KEY);
  const matched = BROWSER_DEVICE_PRESETS.find((preset) => preset.id === stored);
  return matched ? matched.id : "responsive";
}

export function writePreferredDevicePresetId(presetId: BrowserDevicePresetId): void {
  writeStorageItem(DEVICE_PRESET_STORAGE_KEY, presetId);
}
