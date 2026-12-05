export function plainFinding(file, rule, message) {
  return { file, rule, message };
}

export function severityFinding(severity, file, rule, message) {
  return { severity, file, rule, message };
}
