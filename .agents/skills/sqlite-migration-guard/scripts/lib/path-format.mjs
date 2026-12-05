import path from "node:path";

export function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}
