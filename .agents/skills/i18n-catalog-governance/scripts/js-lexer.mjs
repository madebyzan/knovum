import {
  WORD_CHAR,
  scanBlockComment,
  scanLineComment,
  scanQuotedString,
  scanRegexLiteral,
  scanTemplateString,
  startsPair,
} from "./lib/token-scanners.mjs";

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
const REGEX_PREV_PUNCT = new Set([
  "",
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "=",
  "!",
  "&",
  "|",
  "?",
  "+",
  "-",
  "*",
  "%",
  "^",
  "~",
  "<",
  ">",
]);

function canStartRegex(sig) {
  return sig.lastWord ? REGEX_PREV_KEYWORDS.has(sig.lastWord) : REGEX_PREV_PUNCT.has(sig.lastSig);
}

function pushSymbol(sig, ch) {
  sig.lastSig = ch;
  sig.lastWord = "";
}

function consumeWord(ctx, sig) {
  const { source, state } = ctx;
  const start = state.i;
  while (state.i < source.length && WORD_CHAR.test(source[state.i])) {
    state.out.push(source[state.i]);
    state.i += 1;
  }
  sig.lastWord = source.slice(start, state.i);
  sig.lastSig = sig.lastWord[sig.lastWord.length - 1];
}

function consumeWhitespace(ctx) {
  ctx.state.out.push(ctx.source[ctx.state.i]);
  ctx.state.i += 1;
}

function consumePunctuation(ctx, sig) {
  const ch = ctx.source[ctx.state.i];
  if (ch === "{") sig.braceDepth += 1;
  else if (ch === "}" && sig.braceDepth > 0) sig.braceDepth -= 1;
  ctx.state.out.push(ch);
  pushSymbol(sig, ch);
  ctx.state.i += 1;
}

const TOKEN_SCANNERS = [
  {
    starts: (ctx) => startsPair(ctx.source, ctx.state.i, "/", "/"),
    scan: (ctx) => scanLineComment(ctx.source, ctx.state),
  },
  {
    starts: (ctx) => startsPair(ctx.source, ctx.state.i, "/", "*"),
    scan: (ctx) => scanBlockComment(ctx.source, ctx.state),
  },
  {
    starts: (ctx) => ctx.source[ctx.state.i] === "'" || ctx.source[ctx.state.i] === '"',
    scan: (ctx, sig) => {
      const quote = ctx.source[ctx.state.i];
      scanQuotedString(ctx);
      pushSymbol(sig, quote);
    },
  },
  {
    starts: (ctx) => ctx.source[ctx.state.i] === "`",
    scan: (ctx, sig, scanCode) => {
      scanTemplateString(ctx, scanCode);
      pushSymbol(sig, "`");
    },
  },
  {
    starts: (ctx, sig) => ctx.source[ctx.state.i] === "/" && canStartRegex(sig),
    scan: (ctx, sig) => {
      scanRegexLiteral(ctx);
      pushSymbol(sig, "/");
    },
  },
  { starts: (ctx) => WORD_CHAR.test(ctx.source[ctx.state.i]), scan: (ctx, sig) => consumeWord(ctx, sig) },
  { starts: (ctx) => /\s/u.test(ctx.source[ctx.state.i]), scan: (ctx) => consumeWhitespace(ctx) },
];

export function scanJsLexical(source, { preserveStrings = false } = {}) {
  const state = { i: 0, line: 1, out: [], comments: [], strings: [] };
  const ctx = { source, state, preserveStrings };

  function scanCode(stopOnCloseBrace) {
    const sig = { braceDepth: 0, lastSig: "", lastWord: "" };
    while (state.i < source.length) {
      const ch = source[state.i];
      if (ch === "\n") {
        state.out.push("\n");
        state.line += 1;
        state.i += 1;
        continue;
      }
      if (stopOnCloseBrace && ch === "}" && sig.braceDepth === 0) return;
      const scanner = TOKEN_SCANNERS.find((entry) => entry.starts(ctx, sig));
      if (scanner) scanner.scan(ctx, sig, scanCode);
      else consumePunctuation(ctx, sig);
    }
  }

  scanCode(false);
  return { masked: state.out.join(""), comments: state.comments, strings: state.strings };
}

export function stripSourceComments(source, isVue = false) {
  const withoutHtml = isVue ? source.replace(/<!--[\s\S]*?-->/gu, " ") : source;
  return scanJsLexical(withoutHtml, { preserveStrings: true }).masked;
}
