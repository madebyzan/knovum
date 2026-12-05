export const WORD_CHAR = /[A-Za-z0-9_$]/u;

export function startsPair(source, i, first, second) {
  return source[i] === first && source[i + 1] === second;
}

export function isStringEscape(source, state) {
  return source[state.i] === "\\" && state.i + 1 < source.length;
}

function maskChar(preserveStrings, ch) {
  return preserveStrings ? ch : ch === "\n" ? "\n" : " ";
}

function consumeStringEscape(ctx, mask) {
  const { source, state } = ctx;
  const cur = source[state.i];
  const next = source[state.i + 1];
  state.out.push(mask(cur), mask(next));
  if (next === "\n") state.line += 1;
  state.i += 2;
  return cur + next;
}

export function scanLineComment(source, state) {
  const start = state.i + 2;
  state.out.push(" ", " ");
  state.i += 2;
  while (state.i < source.length && source[state.i] !== "\n") {
    state.out.push(" ");
    state.i += 1;
  }
  state.comments.push({ line: state.line, endLine: state.line, text: source.slice(start, state.i) });
}

export function scanBlockComment(source, state) {
  const startLine = state.line;
  const start = state.i + 2;
  state.out.push(" ", " ");
  state.i += 2;
  while (state.i < source.length && !startsPair(source, state.i, "*", "/")) {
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

export function scanQuotedString(ctx) {
  const { source, state } = ctx;
  const mask = (ch) => maskChar(ctx.preserveStrings, ch);
  const quote = source[state.i];
  const startLine = state.line;
  const start = state.i;
  let value = "";
  state.out.push(quote);
  state.i += 1;
  while (state.i < source.length) {
    const cur = source[state.i];
    if (isStringEscape(source, state)) {
      value += consumeStringEscape(ctx, mask);
      continue;
    }
    if (cur === quote) {
      state.out.push(quote);
      state.i += 1;
      break;
    }
    state.out.push(mask(cur));
    if (cur === "\n") state.line += 1;
    value += cur;
    state.i += 1;
  }
  state.strings.push({ line: startLine, start, end: state.i, value });
}

function isRegexEscape(source, state) {
  return isStringEscape(source, state) && source[state.i + 1] !== "\n";
}

export function scanRegexLiteral(ctx) {
  const { source, state } = ctx;
  const mask = (ch) => (ctx.preserveStrings ? ch : " ");
  state.out.push("/");
  state.i += 1;
  let inClass = false;
  while (state.i < source.length && source[state.i] !== "\n") {
    const cur = source[state.i];
    if (isRegexEscape(source, state)) {
      state.out.push(mask(cur), mask(source[state.i + 1]));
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
    state.out.push(mask(cur));
    state.i += 1;
  }
}

function consumeTemplateExpression(ctx, scanCode) {
  const { source, state } = ctx;
  state.out.push("$", "{");
  state.i += 2;
  scanCode(true);
  if (state.i < source.length && source[state.i] === "}") {
    state.out.push("}");
    state.i += 1;
  }
}

export function scanTemplateString(ctx, scanCode) {
  const { source, state } = ctx;
  const mask = (ch) => maskChar(ctx.preserveStrings, ch);
  const startLine = state.line;
  const start = state.i;
  let value = "";
  let hasExpr = false;
  state.out.push("`");
  state.i += 1;
  while (state.i < source.length) {
    const cur = source[state.i];
    if (isStringEscape(source, state)) {
      value += consumeStringEscape(ctx, mask);
      continue;
    }
    if (startsPair(source, state.i, "$", "{")) {
      hasExpr = true;
      consumeTemplateExpression(ctx, scanCode);
      continue;
    }
    if (cur === "`") {
      state.out.push("`");
      state.i += 1;
      break;
    }
    state.out.push(mask(cur));
    if (cur === "\n") state.line += 1;
    value += cur;
    state.i += 1;
  }
  state.strings.push({ line: startLine, start, end: state.i, value, hasExpr });
}
