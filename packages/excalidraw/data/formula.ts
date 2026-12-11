import { isNonDeletedElement } from "@excalidraw/element";

import type { ExcalidrawElement } from "@excalidraw/element/types";

export const getEditableFormula = (
  element: ExcalidrawElement | null | undefined,
) => {
  if (
    element?.type !== "image" ||
    !element.fileId ||
    !isNonDeletedElement(element) ||
    element.locked
  ) {
    return null;
  }

  const metadata = element.customData?.obsidianCanvas;
  if (typeof metadata?.latex !== "string") {
    return null;
  }

  return {
    element,
    fileId: element.fileId,
    latex: metadata.latex,
    display: metadata.display !== false,
  };
};

export const getFormulaSvgSize = (svg: string) => {
  const viewBox = svg.match(/\bviewBox\s*=\s*["']([^"']+)["']/);
  if (!viewBox) {
    return null;
  }
  const [, , width, height] = viewBox[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
    ? { width, height }
    : null;
};
