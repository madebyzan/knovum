import { hostPlatform } from "../desktop/host-platform";

export function systemSansFamily(): string {
  switch (hostPlatform()) {
    case "macos":
      return "PingFang SC";
    case "windows":
      return "Microsoft YaHei UI";
    default:
      throw new Error("System font selection is unsupported on this platform");
  }
}
