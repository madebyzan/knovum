const REGEX_PREV_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "in",
  "of",
  "typeof",
  "void",
  "delete",
  "await",
  "yield",
  "else",
  "do",
]);
const REGEX_PREV_PUNCT = new Set(["", "(", "[", "{", ",", ";", ":", "=", "!", "&", "|", "?", "+", "-", "*", "%", "^", "~", "<", ">"]);

function canStartRegex(lastSig, lastWord) {
  return lastWord ? REGEX_PREV_KEYWORDS.has(lastWord) : REGEX_PREV_PUNCT.has(lastSig);
}

function scanLineComment(source, state) {
  const start = state.i + 2;
  state.out.push(" ", " ");
  state.i += 2;
  while (state.i < source.length && source[state.i] !== "\n") {
    state.out.push(" ");
    state.i += 1;
  }
  state.comments.push({ line: state.line, endLine: state.line, text: source.slice(start, state.i) });
}

function scanBlockComment(source, state) {
  const startLine = state.line;
  const start = state.i + 2;
  state.out.push(" ", " ");
  state.i += 2;
  while (state.i < source.length && !(source[state.i] === "*" && source[state.i + 1] === "/")) {
    if (source[state.i] === "\n") {
      state.out.push("\n");
      state.line += 1;
    } else {
      state.out.push(" ");
    }
    state.i += 1;
  }
  const text = source.slice(start, state.i);
  if (state.i < source.length) {
    state.out.push(" ", " ");
    state.i += 2;
  }
  state.comments.push({ line: startLine, endLine: state.line, text });
}

function scanQuotedString(source, state, preserveStrings) {
  const quote = source[state.i];
  const startLine = state.line;
  const start = state.i;
  let value = "";
  state.out.push(quote);
  state.i += 1;
  while (state.i < source.length) {
    const cur = source[state.i];
    if (cur === "\\" && state.i + 1 < source.length) {
      const next = source[state.i + 1];
      value += cur + next;
      state.out.push(preserveStrings ? cur : " ", preserveStrings ? next : next === "\n" ? "\n" : " ");
      if (next === "\n") state.line += 1;
      state.i += 2;
      continue;
    }
    if (cur === quote) {
      state.out.push(quote);
      state.i += 1;
      break;
    }
    state.out.push(preserveStrings ? cur : cur === "\n" ? "\n" : " ");
    if (cur === "\n") state.line += 1;
    value += cur;
    state.i += 1;
  }
  state.strings.push({ line: startLine, start, end: state.i, value });
}

function scanRegexLiteral(source, state, preserveStrings) {
  state.out.push("/");
  state.i += 1;
  let inClass = false;
  while (state.i < source.length && source[state.i] !== "\n") {
    const cur = source[state.i];
    if (cur === "\\" && state.i + 1 < source.length && source[state.i + 1] !== "\n") {
      state.out.push(preserveStrings ? cur : " ", preserveStrings ? source[state.i + 1] : " ");
      state.i += 2;
      continue;
    }
    if (cur === "[") inClass = true;
    else if (cur === "]") inClass = false;
    else if (cur === "/" && !inClass) {
      state.out.push("/");
      state.i += 1;
      break;
    }
    state.out.push(preserveStrings ? cur : " ");
    state.i += 1;
  }
}

function scanTemplateString(source, state, scanCode, preserveStrings) {
  const startLine = state.line;
  const start = state.i;
  let value = "";
  let hasExpr = false;
  state.out.push("`");
  state.i += 1;
  while (state.i < source.length) {
    const cur = source[state.i];
    if (cur === "\\" && state.i + 1 < source.length) {
      const next = source[state.i + 1];
      value += cur + next;
      state.out.push(preserveStrings ? cur : " ", preserveStrings ? next : next === "\n" ? "\n" : " ");
      if (next === "\n") state.line += 1;
      state.i += 2;
      continue;
    }
    if (cur === "$" && source[state.i + 1] === "{") {
      hasExpr = true;
      state.out.push("$", "{");
      state.i += 2;
      scanCode(true);
      if (state.i < source.length && source[state.i] === "}") {
        state.out.push("}");
        state.i += 1;
      }
      continue;
    }
    if (cur === "`") {
      state.out.push("`");
      state.i += 1;
      break;
    }
    state.out.push(preserveStrings ? cur : cur === "\n" ? "\n" : " ");
    if (cur === "\n") state.line += 1;
    value += cur;
    state.i += 1;
  }
  state.strings.push({ line: startLine, start, end: state.i, value, hasExpr });
}

export function scanJsLexical(source, { preserveStrings = false } = {}) {
  const state = { i: 0, line: 1, out: [], comments: [], strings: [] };

  function scanCode(stopOnCloseBrace) {
    let braceDepth = 0;
    let lastSig = "";
    let lastWord = "";

    while (state.i < source.length) {
      const ch = source[state.i];
      if (ch === "\n") {
        state.out.push("\n");
        state.line += 1;
        state.i += 1;
        continue;
      }
      if (stopOnCloseBrace && ch === "}" && braceDepth === 0) return;

      if (ch === "/" && source[state.i + 1] === "/") {
        scanLineComment(source, state);
      } else if (ch === "/" && source[state.i + 1] === "*") {
        scanBlockComment(source, state);
      } else if (ch === "'" || ch === '"') {
        scanQuotedString(source, state, preserveStrings);
        lastSig = ch;
        lastWord = "";
      } else if (ch === "`") {
        scanTemplateString(source, state, scanCode, preserveStrings);
        lastSig = "`";
        lastWord = "";
      } else if (ch === "/" && canStartRegex(lastSig, lastWord)) {
        scanRegexLiteral(source, state, preserveStrings);
        lastSig = "/";
        lastWord = "";
      } else if (/[A-Za-z0-9_$]/u.test(ch)) {
        const start = state.i;
        while (state.i < source.length && /[A-Za-z0-9_$]/u.test(source[state.i])) {
          state.out.push(source[state.i]);
          state.i += 1;
        }
        lastWord = source.slice(start, state.i);
        lastSig = lastWord[lastWord.length - 1];
      } else if (/\s/u.test(ch)) {
        state.out.push(ch);
        state.i += 1;
      } else {
        if (ch === "{") braceDepth += 1;
        else if (ch === "}" && braceDepth > 0) braceDepth -= 1;
        state.out.push(ch);
        lastSig = ch;
        lastWord = "";
        state.i += 1;
      }
    }
  }

  scanCode(false);
  return { masked: state.out.join(""), comments: state.comments, strings: state.strings };
}

export function stripSourceComments(source, isVue = false) {
  const withoutHtml = isVue ? source.replace(/<!--[\s\S]*?-->/gu, " ") : source;
  return scanJsLexical(withoutHtml, { preserveStrings: true }).masked;
}
