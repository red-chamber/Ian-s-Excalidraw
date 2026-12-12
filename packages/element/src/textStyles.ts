import { colorToHex } from "@excalidraw/common";

import type { FontString } from "./types";

export type TextStyle = Readonly<{
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
}>;

// Offsets refer to originalText, before visual wrapping inserts line breaks.
export type TextStyleRange = TextStyle & Readonly<{ from: number; to: number }>;

const sameStyle = (a: TextStyle, b: TextStyle) =>
  a.fontSize === b.fontSize &&
  a.bold === b.bold &&
  a.italic === b.italic &&
  a.color === b.color;

const appendRange = (ranges: TextStyleRange[], range: TextStyleRange) => {
  const { from, to, fontSize, bold, italic, color } = range;
  if (from >= to || (!fontSize && !bold && !italic && !color)) {
    return;
  }
  const previous = ranges.at(-1);
  if (previous?.to === from && sameStyle(previous, range)) {
    ranges[ranges.length - 1] = { ...previous, to };
  } else {
    ranges.push(range);
  }
};

export const applyTextStyle = (
  ranges: readonly TextStyleRange[],
  from: number,
  to: number,
  patch: TextStyle,
): readonly TextStyleRange[] => {
  if (from >= to) {
    return ranges;
  }
  const next: TextStyleRange[] = [];
  const apply = (start: number, end: number, style: TextStyle = {}) => {
    const { fontSize, bold, italic, color } = { ...style, ...patch };
    appendRange(next, {
      from: start,
      to: end,
      ...(fontSize && { fontSize }),
      ...(bold && { bold: true }),
      ...(italic && { italic: true }),
      ...(color && { color }),
    });
  };
  let cursor = from;
  for (const range of ranges) {
    if (range.to <= from) {
      appendRange(next, range);
    } else if (range.from >= to) {
      apply(cursor, to);
      cursor = to;
      appendRange(next, range);
    } else {
      const start = Math.max(from, range.from);
      const end = Math.min(to, range.to);
      appendRange(next, { ...range, to: start });
      apply(cursor, start);
      apply(start, end, range);
      appendRange(next, { ...range, from: end });
      cursor = end;
    }
  }
  apply(cursor, to);
  return next;
};

/** Move unaffected styles with their text. New text inherits the style at the start of each replacement. */
export const replaceTextStyleRanges = (
  ranges: readonly TextStyleRange[],
  changes: readonly { from: number; to: number; insert: string }[],
) => {
  const next: TextStyleRange[] = [];
  let cursor = 0;
  let delta = 0;
  let index = 0;

  const appendUntil = (end: number) => {
    for (; ranges[index] && ranges[index].from < end; index++) {
      const range = ranges[index];
      appendRange(next, {
        ...range,
        from: Math.max(cursor, range.from) + delta,
        to: Math.min(end, range.to) + delta,
      });
      if (range.to > end) {
        break;
      }
    }
  };

  for (const { from, to, insert } of changes) {
    appendUntil(from);
    const style = ranges[index];
    if (style && style.from <= from && insert.length) {
      appendRange(next, {
        ...style,
        from: from + delta,
        to: from + delta + insert.length,
      });
    }
    while (ranges[index] && ranges[index].to <= to) {
      index++;
    }
    cursor = to;
    delta += insert.length - (to - from);
  }
  appendUntil(Infinity);
  return next;
};

export const mapTextStyles = (
  ranges: readonly TextStyleRange[],
  mapPosition: (position: number, association: -1 | 1) => number,
): readonly TextStyleRange[] => {
  if (!ranges.length) {
    return ranges;
  }
  const next: TextStyleRange[] = [];
  for (const range of ranges) {
    appendRange(next, {
      ...range,
      from: mapPosition(range.from, 1),
      to: mapPosition(range.to, -1),
    });
  }
  return next;
};

export const getCommonTextStyleValue = <K extends keyof TextStyle>(
  ranges: readonly TextStyleRange[],
  from: number,
  to: number,
  key: K,
  fallback: TextStyle[K],
) => {
  let cursor = from;
  let value = fallback;
  for (const range of ranges) {
    if (range.to <= from) {
      continue;
    }
    if (range.from >= to) {
      break;
    }
    const current = range[key] ?? fallback;
    if (cursor === from && range.from <= from) {
      value = current;
    }
    if (current !== value || (cursor < range.from && value !== fallback)) {
      return undefined;
    }
    cursor = range.to;
  }
  return cursor < to && value !== fallback ? undefined : value;
};

export const restoreTextStyles = (ranges: unknown, length: number) => {
  if (!Array.isArray(ranges)) {
    return undefined;
  }
  const valid: TextStyleRange[] = ranges.flatMap((range) => {
    if (!Number.isInteger(range?.from) || !Number.isInteger(range?.to)) {
      return [];
    }
    const { from, to, fontSize, bold, italic, color } = range;
    const hex =
      typeof color === "string" && color.length <= 64
        ? colorToHex(color)
        : null;
    return [
      {
        from: Math.max(0, from),
        to: Math.min(length, to),
        ...(Number.isFinite(fontSize) &&
          fontSize >= 1 &&
          fontSize <= 1000 && { fontSize }),
        ...(bold === true && { bold }),
        ...(italic === true && { italic }),
        ...(hex && { color: hex }),
      },
    ];
  });
  const result: TextStyleRange[] = [];
  for (const range of valid.sort((a, b) => a.from - b.from)) {
    appendRange(result, {
      ...range,
      from: Math.max(range.from, result.at(-1)?.to ?? 0),
    });
  }
  return result.length ? result : undefined;
};

export const getStyledTextFont = (font: FontString, style?: TextStyle) => {
  const size = style?.fontSize
    ? font.replace(/^\S+px /, `${style.fontSize}px `)
    : font;
  return `${style?.italic ? "italic " : ""}${
    style?.bold ? "bold " : ""
  }${size}` as FontString;
};
