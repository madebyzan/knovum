function maskOrNewline(ch) {
  return ch === "\n" ? "\n" : " ";
}

function startsPair(src, i, first, second) {
  return src[i] === first && src[i + 1] === second;
}

function consumeLineComment(src, out, start) {
  let i = start;
  while (i < src.length && src[i] !== "\n") {
    out.push(" ");
    i += 1;
  }
  return i;
}

function consumeBlockComment(src, out, start) {
  let i = start;
  out.push(" ", " ");
  i += 2;
  while (i < src.length && !startsPair(src, i, "*", "/")) {
    out.push(maskOrNewline(src[i]));
    i += 1;
  }
  if (i < src.length) {
    out.push(" ", " ");
    i += 2;
  }
  return i;
}

function consumeQuoted(src, out, start) {
  let i = start;
  const quote = src[i];
  out.push(quote);
  i += 1;
  while (i < src.length) {
    if (src[i] === "\\" && i + 1 < src.length) {
      out.push(" ", maskOrNewline(src[i + 1]));
      i += 2;
      continue;
    }
    if (src[i] === quote) {
      out.push(quote);
      return i + 1;
    }
    out.push(maskOrNewline(src[i]));
    i += 1;
  }
  return i;
}

const MASK_CONSUMERS = [
  { starts: (src, i) => startsPair(src, i, "/", "/"), consume: consumeLineComment },
  { starts: (src, i) => startsPair(src, i, "/", "*"), consume: consumeBlockComment },
  { starts: (src, i) => "'\"`".includes(src[i]), consume: consumeQuoted },
];

export function maskJsCommentsAndStrings(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const consumer = MASK_CONSUMERS.find((candidate) => candidate.starts(src, i));
    if (consumer) {
      i = consumer.consume(src, out, i);
      continue;
    }
    out.push(src[i]);
    i += 1;
  }
  return out.join("");
}
