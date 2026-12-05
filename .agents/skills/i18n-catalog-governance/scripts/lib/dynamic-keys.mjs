function flagDynamic(findings, rule, message) {
  findings.push({ file: "dynamic-keys", rule, message });
}

function auditDynamicKeys(baseKeys, dynamicKeys, findings) {
  const seenKeys = new Set();
  for (const key of dynamicKeys) {
    if (seenKeys.has(key)) flagDynamic(findings, "duplicate-dynamic-key", `duplicate dynamic key "${key}"`);
    seenKeys.add(key);
    if (!baseKeys.has(key)) {
      flagDynamic(findings, "unresolved-dynamic-key", `dynamic key "${key}" missing from base locale`);
    }
  }
}

function prefixIsValid(prefix) {
  return prefix.endsWith(".") && prefix.split(".").filter(Boolean).length >= 2;
}

function auditOnePrefix(baseKeys, prefix, findings) {
  if (!prefixIsValid(prefix)) {
    flagDynamic(findings, "invalid-dynamic-prefix", `prefix "${prefix}" must end with "." and have >= 2 segments`);
    return;
  }
  if (![...baseKeys].some((key) => key.startsWith(prefix))) {
    flagDynamic(findings, "unresolved-dynamic-prefix", `prefix "${prefix}" matches no base keys`);
  }
}

function auditDynamicPrefixes(baseKeys, dynamicPrefixes, findings) {
  const seenPrefixes = new Set();
  for (const prefix of dynamicPrefixes) {
    if (seenPrefixes.has(prefix)) {
      flagDynamic(findings, "duplicate-dynamic-prefix", `duplicate prefix "${prefix}"`);
    }
    seenPrefixes.add(prefix);
    auditOnePrefix(baseKeys, prefix, findings);
  }
  return seenPrefixes;
}

function auditPrefixOverlaps(seenPrefixes, findings) {
  const sorted = [...seenPrefixes].toSorted();
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      if (sorted[j].startsWith(sorted[i])) {
        flagDynamic(
          findings,
          "overlapping-dynamic-prefix",
          `prefix "${sorted[j]}" overlaps "${sorted[i]}"`,
        );
      }
    }
  }
}

export function auditDynamicDeclarations(baseKeys, dynamicKeys, dynamicPrefixes, findings) {
  auditDynamicKeys(baseKeys, dynamicKeys, findings);
  const seenPrefixes = auditDynamicPrefixes(baseKeys, dynamicPrefixes, findings);
  auditPrefixOverlaps(seenPrefixes, findings);
}
