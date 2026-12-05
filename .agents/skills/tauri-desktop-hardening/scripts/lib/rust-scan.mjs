const WORD_CHAR_RX = /[A-Za-z0-9_]/u;

function atRawCandidate(src, i, prev) {
  return (src[i] === "r" || src[i] === "b" || src[i] === "c") && !WORD_CHAR_RX.test(prev);
}

function consumeLineComment(src, i, out) {
  let k = i;
  while (k < src.length && src[k] !== "\n") {
    out.push(" ");
    k += 1;
  }
  return k;
}

function consumeBlockComment(src, i, out) {
  let depth = 1;
  let k = i + 2;
  out.push(" ", " ");
  while (k < src.length && depth > 0) {
    if (src[k] === "/" && src[k + 1] === "*") {
      depth += 1;
      out.push(" ", " ");
      k += 2;
    } else if (src[k] === "*" && src[k + 1] === "/") {
      depth -= 1;
      out.push(" ", " ");
      k += 2;
    } else {
      out.push(src[k] === "\n" ? "\n" : " ");
      k += 1;
    }
  }
  return k;
}

function consumeQuotedString(src, i, out) {
  let k = i + 1;
  out.push(" ");
  while (k < src.length) {
    if (src[k] === "\\" && k + 1 < src.length) {
      out.push(" ", src[k + 1] === "\n" ? "\n" : " ");
      k += 2;
    } else if (src[k] === '"') {
      out.push(" ");
      k += 1;
      break;
    } else {
      out.push(src[k] === "\n" ? "\n" : " ");
      k += 1;
    }
  }
  return k;
}

function skipRawStringPrefix(src, i) {
  let k = i;
  if (src[k] === "b" || src[k] === "c") k += 1;
  if (src[k] !== "r") return null;
  k += 1;
  let hashes = 0;
  while (src[k] === "#") {
    hashes += 1;
    k += 1;
  }
  return src[k] === '"' ? { quoteIdx: k, hashes } : null;
}

function consumeRawStringBody(src, k, out, closer) {
  while (k < src.length) {
    if (src.startsWith(closer, k)) {
      for (let p = 0; p < closer.length; p += 1) out.push(" ");
      return k + closer.length;
    }
    out.push(src[k] === "\n" ? "\n" : " ");
    k += 1;
  }
  return k;
}

function tryConsumeRawString(src, i, out) {
  const prefix = skipRawStringPrefix(src, i);
  if (!prefix) return -1;
  for (let p = i; p <= prefix.quoteIdx; p += 1) out.push(" ");
  return consumeRawStringBody(src, prefix.quoteIdx + 1, out, `"${"#".repeat(prefix.hashes)}`);
}

function consumeEscapedCharLiteral(src, i, out) {
  let k = i + 2;
  while (k < src.length && src[k] !== "\n" && src[k] !== "'") k += 1;
  if (src[k] !== "'") return -1;
  for (let p = i; p <= k; p += 1) out.push(" ");
  return k + 1;
}

function isSimpleCharLiteral(src, i) {
  return i + 2 < src.length && src[i + 1] !== "\n" && src[i + 1] !== "'" && src[i + 2] === "'";
}

function tryConsumeCharLiteral(src, i, out) {
  if (src[i] !== "'") return -1;
  if (src[i + 1] === "\\") return consumeEscapedCharLiteral(src, i, out);
  if (!isSimpleCharLiteral(src, i)) return -1;
  out.push(" ", " ", " ");
  return i + 3;
}

function consumeOrAdvanceOne(src, i, out, tryConsume) {
  const next = tryConsume(src, i, out);
  if (next !== -1) return next;
  out.push(src[i]);
  return i + 1;
}

const RUST_SCANNERS = [
  { at: (src, i) => src[i] === "/" && src[i + 1] === "/", consume: consumeLineComment },
  { at: (src, i) => src[i] === "/" && src[i + 1] === "*", consume: consumeBlockComment },
  {
    at: atRawCandidate,
    consume: (src, i, out) => consumeOrAdvanceOne(src, i, out, tryConsumeRawString),
  },
  { at: (src, i) => src[i] === '"', consume: consumeQuotedString },
  {
    at: (src, i) => src[i] === "'",
    consume: (src, i, out) => consumeOrAdvanceOne(src, i, out, tryConsumeCharLiteral),
  },
];

export function maskRustCode(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const prev = i > 0 ? src[i - 1] : " ";
    const scanner = RUST_SCANNERS.find((entry) => entry.at(src, i, prev));
    if (scanner) {
      i = scanner.consume(src, i, out);
      continue;
    }
    out.push(src[i]);
    i += 1;
  }
  return out.join("");
}

const BRACKET_DELTAS = {
  "(": [1, 0, 0],
  ")": [-1, 0, 0],
  "<": [0, 1, 0],
  ">": [0, -1, 0],
  "[": [0, 0, 1],
  "]": [0, 0, -1],
};

function isTopLevel(depth) {
  return depth.paren === 0 && depth.angle === 0 && depth.bracket === 0;
}

function applyBracketDelta(depth, delta) {
  depth.paren = Math.max(0, depth.paren + delta[0]);
  depth.angle = Math.max(0, depth.angle + delta[1]);
  depth.bracket = Math.max(0, depth.bracket + delta[2]);
}

export function splitTopLevelCommas(text) {
  const parts = [];
  const depth = { paren: 0, angle: 0, bracket: 0 };
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const delta = BRACKET_DELTAS[text[i]];
    if (delta) {
      applyBracketDelta(depth, delta);
      continue;
    }
    if (text[i] === "," && isTopLevel(depth)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

export function extractBalancedParen(text, openIdx) {
  let depth = 1;
  let i = openIdx + 1;
  while (i < text.length && depth > 0) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") depth -= 1;
    i += 1;
  }
  return depth === 0 ? text.slice(openIdx + 1, i - 1) : "";
}
