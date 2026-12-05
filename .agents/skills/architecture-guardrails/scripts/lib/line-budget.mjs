export const DEFAULT_LINE_LIMITS = {
  ".vue": 280,
  ".ts": 250,
  ".tsx": 250,
  ".js": 250,
  ".mjs": 250,
  ".rs": 350,
  ".py": 350,
};

export function countNonBlankLines(content) {
  return content.split("\n").filter((line) => line.trim().length > 0).length;
}
