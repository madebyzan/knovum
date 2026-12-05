export function splitCsv(raw) {
  return raw
    ? raw
        .split(",")
        .map((segment) => segment.trim())
        .filter(Boolean)
    : null;
}
