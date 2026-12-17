import { getHostPlatform } from "../desktop/host-platform";

export function systemSansFamily(): string {
  switch (getHostPlatform()) {
    case "macos":
      return "PingFang SC";
    case "windows":
      return "Microsoft YaHei UI";
    default:
      throw new Error("System font selection is unsupported on this platform");
  }
}
