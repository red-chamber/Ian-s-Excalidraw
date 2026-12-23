import { getMathSpans } from "./mathSpans";
import { getTextHeadings } from "./textHeadings";
import { applyTextStyle } from "./textStyles";

import type { MathVector } from "./mathEngine";
import type { TextStyle, TextStyleRange } from "./textStyles";
import type { ExcalidrawElement } from "./types";

let engine: typeof import("./mathEngine") | undefined;
let enginePromise: Promise<void> | undefined;

export const loadMathText = () =>
  (enginePromise ??= import("./mathEngine")
    .then((module) => {
      engine = module;
    })
    .catch((error) => {
      enginePromise = undefined;
      throw error;
    }));

export const isMathTextReady = () => !!engine;

export const loadMathTextForElements = async (
  elements: readonly ExcalidrawElement[] | null | undefined,
) => {
  if (
    !engine &&
    elements?.some(
      (element) =>
        element.type === "text" &&
        !element.isDeleted &&
        typeof element.originalText === "string" &&
        getMathSpans(element.originalText).length > 0,
    )
  ) {
    await loadMathText();
  }
};

export const getReadyMathVector = (latex: string, display: boolean) =>
  engine?.getMathVector(latex, display);

export const renderMathVector = async (latex: string, display: boolean) => {
  await loadMathText();
  return engine!.getMathVector(latex, display);
};

export type MathTextRun =
  | { type: "text"; text: string; x: number; width: number; style?: TextStyle }
  | {
      type: "math";
      vector: MathVector;
      scale: number;
      x: number;
      width: number;
    };

export type MathTextLine = {
  runs: MathTextRun[];
  width: number;
  height: number;
  baseline: number;
  display: boolean;
};

export type MathTextLayout = {
  text: string;
  lines: MathTextLine[];
  width: number;
  height: number;
};

let segmenter: Intl.Segmenter | undefined;
const wrapSegments = (text: string) =>
  typeof Intl.Segmenter === "function"
    ? Array.from(
        (segmenter ??= new Intl.Segmenter()).segment(text),
        ({ segment }) => segment,
      )
    : text.match(
        /\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu,
      ) ?? [];

export const layoutMathText = (
  source: string,
  fontSize: number,
  lineHeight: number,
  maxWidth: number,
  measure: (text: string, style?: TextStyle) => number,
  localStyles: readonly TextStyleRange[] = [],
): MathTextLayout | null => {
  const spans = engine && source.includes("$") ? getMathSpans(source) : [];
  const headings = getTextHeadings(source);
  if (!spans.length && !localStyles.length && !headings.length) {
    return null;
  }

  const styles = headings.reduce(
    (ranges, heading) =>
      applyTextStyle(ranges, heading.contentFrom, heading.to, {
        fontSize: fontSize * heading.scale,
        bold: true,
      }),
    localStyles,
  );
  const headingPrefixes = new Map(
    headings.map(({ from, contentFrom }) => [from, contentFrom]),
  );
  const lines: MathTextLine[] = [];
  const wrapped: string[] = [];
  let runs: MathTextRun[] = [];
  let rawParts: string[] = [];
  let text = "";
  let styleIndex = 0;
  let style: TextStyleRange | undefined;
  let width = 0;
  let height = 0;
  let display = false;
  let usedMath = false;
  let afterDisplay = false;
  const textAscent = Math.min(lineHeight, (lineHeight + 0.62 * fontSize) / 2);
  const textDescent = Math.max(0, lineHeight - textAscent);
  const measureText = (value: string) => measure(value, style);

  const flushText = () => {
    if (text) {
      const measured = measureText(text);
      runs.push({ type: "text", text, x: width, width: measured, style });
      rawParts.push(text);
      width += measured;
      text = "";
    }
  };

  const finishLine = (soft = false) => {
    if (soft) {
      text = text.trimEnd();
    }
    flushText();
    let ascent = display ? 0 : textAscent;
    let descent = display ? 0 : textDescent;
    for (const run of runs) {
      if (run.type === "math") {
        const [, top, , vectorHeight] = run.vector.viewBox;
        ascent = Math.max(ascent, -top * run.scale);
        descent = Math.max(descent, (top + vectorHeight) * run.scale);
      } else if (run.style?.fontSize) {
        const scale = run.style.fontSize / fontSize;
        ascent = Math.max(ascent, textAscent * scale);
        descent = Math.max(descent, textDescent * scale);
      }
    }
    const padding = display ? fontSize * 0.25 : 0;
    const lineBoxHeight = ascent + descent + 2 * padding;
    lines.push({
      runs,
      width,
      height: lineBoxHeight,
      baseline: height + padding + ascent,
      display,
    });
    wrapped.push(rawParts.join(""));
    height += lineBoxHeight;
    runs = [];
    rawParts = [];
    display = false;
    width = 0;
  };

  const appendSegment = (segment: string) => {
    if (
      width + measureText(text + segment) > maxWidth &&
      (text || runs.length)
    ) {
      finishLine(true);
      segment = segment.trimStart();
    }
    if (measureText(segment) > maxWidth) {
      for (const char of segment) {
        if (text && measureText(text + char) > maxWidth) {
          finishLine(true);
        }
        text += char;
      }
    } else {
      text += segment;
    }
  };

  const appendPart = (part: string) => {
    if (
      Number.isFinite(maxWidth) &&
      width + measureText(text + part) > maxWidth
    ) {
      for (const segment of wrapSegments(part)) {
        appendSegment(segment);
      }
    } else {
      text += part;
    }
  };

  const appendText = (value: string, start: number) => {
    if (afterDisplay && value) {
      const length = value.length;
      value = value.replace(/^[ \t]*\n/, "");
      start += length - value.length;
      afterDisplay = false;
    }
    const parts = value.split("\n");
    for (const [index, part] of parts.entries()) {
      if (index) {
        finishLine();
        start++;
      }
      const end = start + part.length;
      const origin = start;
      start = Math.min(end, headingPrefixes.get(start) ?? start);
      while (start < end) {
        while (styles[styleIndex] && styles[styleIndex].to <= start) {
          styleIndex++;
        }
        const range = styles[styleIndex];
        const active = range && range.from <= start ? range : undefined;
        if (style !== active) {
          flushText();
          style = active;
        }
        const limit = Math.min(end, active?.to ?? range?.from ?? end);
        appendPart(part.slice(start - origin, limit - origin));
        start = limit;
      }
    }
  };

  let offset = 0;
  let headingIndex = 0;
  for (const span of spans) {
    appendText(source.slice(offset, span.from), offset);
    const raw = source.slice(span.from, span.to);
    offset = span.to;
    let vector: MathVector;
    try {
      vector = engine!.getMathVector(span.latex, span.display);
    } catch {
      appendText(raw, span.from);
      continue;
    }
    usedMath = true;
    while (headings[headingIndex]?.to <= span.from) {
      headingIndex++;
    }
    const heading = headings[headingIndex];
    const headingScale =
      heading && heading.contentFrom <= span.from ? heading.scale : 1;
    const scale = Math.min(
      (fontSize * headingScale) / 1000,
      maxWidth / vector.viewBox[2],
    );
    const mathWidth = vector.viewBox[2] * scale;
    if (
      (span.display && (runs.length || text.trim())) ||
      (!span.display &&
        width + measureText(text) + mathWidth > maxWidth &&
        (text || runs.length))
    ) {
      finishLine(true);
    }
    flushText();
    display = span.display;
    afterDisplay = false;
    runs.push({ type: "math", vector, x: width, width: mathWidth, scale });
    rawParts.push(raw);
    width += mathWidth;
    if (display) {
      finishLine();
      afterDisplay = true;
    }
  }
  appendText(source.slice(offset), offset);
  if (!afterDisplay || text || runs.length) {
    finishLine();
  }
  return usedMath || styles.length
    ? {
        text: wrapped.join("\n"),
        lines,
        height,
        width: Math.max(...lines.map((line) => line.width)),
      }
    : null;
};

export const getMathLineOffset = (
  line: MathTextLine,
  width: number,
  align: string,
) =>
  line.display || align === "center"
    ? (width - line.width) / 2
    : align === "right"
    ? width - line.width
    : 0;
