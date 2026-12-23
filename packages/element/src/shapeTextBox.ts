import { getFontString } from "@excalidraw/common";
import { clamp } from "@excalidraw/math";

import { wrapText } from "./textWrapping";
import { isTableElement } from "./table";
import {
  getLineHeightInPx,
  getLineWidth,
  measureTextElementRuns,
  normalizeText,
} from "./textMeasurements";

import type { RenderEnvironment } from "./renderEnvironment";
import type {
  ExcalidrawElement,
  ExcalidrawGenericElement,
  ExcalidrawTextElement,
} from "./types";

// The box is stored in the container's local axes, as fractions of its size.
export type ShapeTextBox = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
}>;

export const isShapeTextContainer = <T extends ExcalidrawElement>(
  element: T | null | undefined,
): element is T & ExcalidrawGenericElement =>
  (element?.type === "rectangle" && !isTableElement(element)) ||
  element?.type === "diamond" ||
  (element?.type === "ellipse" && !element.arc);

const getCenteredTextBoundsFactor = (container: ExcalidrawElement) =>
  container.type === "ellipse"
    ? Math.SQRT1_2
    : container.type === "diamond"
    ? 0.5
    : 1;

const centerTextBox = (width: number, height: number): ShapeTextBox => ({
  x: (1 - width) / 2,
  y: (1 - height) / 2,
  width,
  height,
});

export const fitShapeTextBox = (container: ExcalidrawElement): ShapeTextBox => {
  const size = 0.9 * getCenteredTextBoundsFactor(container);
  return centerTextBox(size, size);
};

export const isShapeTextBoxInside = (
  container: ExcalidrawElement,
  { x, y, width, height }: ShapeTextBox,
) => {
  if (
    ![x, y, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  ) {
    return false;
  }
  const edgeX = 2 * Math.max(Math.abs(x - 0.5), Math.abs(x + width - 0.5));
  const edgeY = 2 * Math.max(Math.abs(y - 0.5), Math.abs(y + height - 0.5));
  if (container.type === "ellipse") {
    return edgeX ** 2 + edgeY ** 2 <= 1 + 1e-9;
  }
  if (container.type === "diamond") {
    return edgeX + edgeY <= 1 + 1e-9;
  }
  return Math.max(edgeX, edgeY) <= 1 + 1e-9;
};

export const getShapeTextGeometry = (
  container: ExcalidrawElement,
  box: ShapeTextBox,
) => {
  const width = box.width * container.width;
  const height = box.height * container.height;
  const dx = (box.x + box.width / 2 - 0.5) * container.width;
  const dy = (box.y + box.height / 2 - 0.5) * container.height;
  const cos = Math.cos(container.angle);
  const sin = Math.sin(container.angle);
  return {
    x: container.x + (container.width - width) / 2 + dx * cos - dy * sin,
    y: container.y + (container.height - height) / 2 + dx * sin + dy * cos,
    width,
    height,
    angle: container.angle,
  };
};

export const getShapeTextLayout = (
  container: ExcalidrawElement,
  element: ExcalidrawTextElement,
  shapeTextBox: ShapeTextBox,
  originalText = element.originalText,
  renderEnvironment?: RenderEnvironment,
) => {
  const box = isShapeTextBoxInside(container, shapeTextBox)
    ? shapeTextBox
    : fitShapeTextBox(container);
  const geometry = getShapeTextGeometry(container, box);
  const width = Math.max(1, geometry.width);
  const styled = measureTextElementRuns(
    element,
    width,
    renderEnvironment,
    originalText,
  );
  return {
    ...geometry,
    shapeTextBox: box,
    autoResize: false,
    text:
      styled?.text ??
      wrapText(originalText, getFontString(element), width, renderEnvironment),
  };
};

export const fitShapeToText = (
  container: ExcalidrawGenericElement,
  label: ExcalidrawTextElement,
  renderEnvironment?: RenderEnvironment,
) => {
  if (
    !label.originalText.trim() ||
    container.width <= 0 ||
    container.height <= 0
  ) {
    return null;
  }

  const font = getFontString(label);
  const lineHeight = getLineHeightInPx(label.fontSize, label.lineHeight);
  const source = normalizeText(label.originalText);
  const measure = (width: number) => {
    const styled = measureTextElementRuns(label, width, renderEnvironment);
    if (styled) {
      return styled;
    }
    const text = Number.isFinite(width)
      ? wrapText(source, font, width, renderEnvironment)
      : source;
    const lines = text.split("\n").map((line) => ({
      width: getLineWidth(line, font, renderEnvironment),
      height: lineHeight,
      runs: [],
    }));
    return {
      text,
      lines,
      width: lines.reduce((max, line) => Math.max(max, line.width), 0),
      height: lines.length * lineHeight,
    };
  };

  const intrinsic = measure(Infinity);
  const textArea = intrinsic.lines.reduce(
    (area, line) => area + line.width * line.height,
    0,
  );
  const widestFormula = intrinsic.lines.reduce(
    (max, line) =>
      line.runs.reduce(
        (max, run) => (run.type === "math" ? Math.max(max, run.width) : max),
        max,
      ),
    0,
  );
  const factor = getCenteredTextBoundsFactor(container);
  const availableWidth = container.width * factor;
  const availableHeight = container.height * factor;
  const areaScale = Math.sqrt(1.3);
  const shortestSide = Math.min(availableWidth, availableHeight);
  // Reserve the same inset on each side of the usable rectangle. On a
  // diamond or ellipse that rectangle is inscribed in the shape.
  const textWidth =
    availableWidth + (availableWidth - shortestSide) * (areaScale - 1);
  const textHeight =
    availableHeight + (availableHeight - shortestSide) * (areaScale - 1);
  const tolerance = 1e-5;
  const fits = (
    layout: ReturnType<typeof measure>,
    width: number,
    height: number,
  ) => layout.width <= width + tolerance && layout.height <= height + tolerance;

  const fitsAtScale = (scale: number) =>
    fits(
      measure(availableWidth * scale),
      availableWidth * scale,
      availableHeight * scale,
    ) &&
    fits(measure(textWidth * scale), textWidth * scale, textHeight * scale);

  // Area gives a lower bound. Reflow at the original aspect ratio to account
  // for blank lines, wrapping, and the width of unbreakable formula runs.
  let minimum = Math.max(
    Math.sqrt(textArea / (availableWidth * availableHeight)),
    Math.max(1, widestFormula) / availableWidth,
    1 / availableHeight,
  );
  let estimate = Math.max(
    minimum,
    intrinsic.width / availableWidth,
    intrinsic.height / availableHeight,
  );
  if (fitsAtScale(minimum)) {
    estimate = minimum;
  } else {
    for (let i = 0; i < 16; i++) {
      const candidate = Math.sqrt(minimum * estimate);
      if (fitsAtScale(candidate)) {
        estimate = candidate;
      } else {
        minimum = candidate;
      }
    }
  }

  const scale = estimate * areaScale;
  const width = container.width * scale;
  const height = container.height * scale;
  const box = centerTextBox(
    (textWidth * estimate) / width,
    (textHeight * estimate) / height,
  );

  // Resize with the rotated top-left corner as the fixed point.
  const halfWidthChange = (width - container.width) / 2;
  const halfHeightChange = (height - container.height) / 2;
  const cos = Math.cos(container.angle);
  const sin = Math.sin(container.angle);
  const card = {
    width,
    height,
    x: container.x + (cos - 1) * halfWidthChange - sin * halfHeightChange,
    y: container.y + sin * halfWidthChange + (cos - 1) * halfHeightChange,
  };

  const textGeometry = getShapeTextGeometry({ ...container, ...card }, box);
  return {
    card,
    text: {
      ...textGeometry,
      shapeTextBox: box,
      autoResize: false,
      text: measure(textGeometry.width).text,
    },
  };
};

export const moveShapeTextBox = (
  container: ExcalidrawElement,
  original: ShapeTextBox,
  dx: number,
  dy: number,
  handle = "",
): ShapeTextBox => {
  const cos = Math.cos(container.angle);
  const sin = Math.sin(container.angle);
  const x = (dx * cos + dy * sin) / Math.max(container.width, 1);
  const y = (dy * cos - dx * sin) / Math.max(container.height, 1);
  const minWidth = Math.min(original.width, 6 / Math.max(container.width, 1));
  const minHeight = Math.min(
    original.height,
    6 / Math.max(container.height, 1),
  );
  const leftDelta = Math.min(x, original.width - minWidth);
  const topDelta = Math.min(y, original.height - minHeight);
  const next = handle
    ? {
        x: original.x + (handle.includes("w") ? leftDelta : 0),
        y: original.y + (handle.includes("n") ? topDelta : 0),
        width: handle.includes("w")
          ? original.width - leftDelta
          : handle.includes("e")
          ? Math.max(minWidth, original.width + x)
          : original.width,
        height: handle.includes("n")
          ? original.height - topDelta
          : handle.includes("s")
          ? Math.max(minHeight, original.height + y)
          : original.height,
      }
    : { ...original, x: original.x + x, y: original.y + y };

  if (container.type === "rectangle") {
    if (!handle) {
      return {
        ...next,
        x: clamp(next.x, 0, 1 - next.width),
        y: clamp(next.y, 0, 1 - next.height),
      };
    }
    const left = Math.max(0, next.x);
    const top = Math.max(0, next.y);
    return {
      x: left,
      y: top,
      width: Math.min(1, next.x + next.width) - left,
      height: Math.min(1, next.y + next.height) - top,
    };
  }
  if (isShapeTextBoxInside(container, next)) {
    return next;
  }
  // Keep the furthest valid box along the gesture without flipping a handle
  // or changing the box size during a drag.
  let low = 0;
  let high = 1;
  const start = handle
    ? original
    : {
        ...original,
        x: (1 - original.width) / 2,
        y: (1 - original.height) / 2,
      };
  let result = start;
  for (let i = 0; i < 20; i++) {
    const t = (low + high) / 2;
    const candidate = {
      x: start.x + (next.x - start.x) * t,
      y: start.y + (next.y - start.y) * t,
      width: start.width + (next.width - start.width) * t,
      height: start.height + (next.height - start.height) * t,
    };
    if (isShapeTextBoxInside(container, candidate)) {
      result = candidate;
      low = t;
    } else {
      high = t;
    }
  }
  return result;
};

export const getShapeTextVerticalOffset = (
  element: ExcalidrawTextElement,
  contentHeight: number,
) => {
  if (!element.shapeTextBox || element.verticalAlign === "top") {
    return 0;
  }
  return (
    Math.max(0, element.height - contentHeight) /
    (element.verticalAlign === "middle" ? 2 : 1)
  );
};
