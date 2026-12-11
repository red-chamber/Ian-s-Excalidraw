export type MathSpan = {
  from: number;
  to: number;
  latex: string;
  display: boolean;
};

const isEscaped = (text: string, index: number) => {
  let backslashes = 0;
  while (text[index - backslashes - 1] === "\\") {
    backslashes++;
  }
  return backslashes % 2 !== 0;
};

const runLength = (text: string, start: number) => {
  let end = start + 1;
  while (text[end] === text[start]) {
    end++;
  }
  return end - start;
};

export const getMathSpans = (text: string): MathSpan[] => {
  if (!text.includes("$")) {
    return [];
  }
  const spans: MathSpan[] = [];
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "\x60" && !isEscaped(text, index)) {
      const fence = "\x60".repeat(runLength(text, index));
      const end = text.indexOf(fence, index + fence.length);
      if (end !== -1) {
        index = end + fence.length - 1;
      } else {
        index += fence.length - 1;
      }
      continue;
    }
    if (text[index] !== "$" || isEscaped(text, index)) {
      continue;
    }
    const length = runLength(text, index);
    const contentStart = index + length;
    if (length > 2 || (length === 1 && /\s/.test(text[contentStart] ?? " "))) {
      index = contentStart - 1;
      continue;
    }

    for (let end = contentStart; end < text.length; end++) {
      if (length === 1 && (text[end] === "\n" || text[end] === "\r")) {
        break;
      }
      if (text[end] !== "$" || isEscaped(text, end)) {
        continue;
      }
      const closingLength = runLength(text, end);
      if (closingLength !== length) {
        if (length === 1) {
          break;
        }
        end += closingLength - 1;
        continue;
      }
      const latex = text.slice(contentStart, end).trim();
      if (
        latex &&
        (length === 2 ||
          (!/\s/.test(text[end - 1]) && !/\d/.test(text[end + 1] ?? "")))
      ) {
        spans.push({
          from: index,
          to: end + length,
          latex,
          display: length === 2,
        });
        index = end + length - 1;
        break;
      }
    }
  }
  return spans;
};
