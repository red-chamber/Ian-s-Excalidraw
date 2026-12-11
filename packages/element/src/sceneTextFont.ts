import { arrayToMap } from "@excalidraw/common";

import { getContainerElement } from "./boundText";
import { newElementWith } from "./mutateElement";
import { refreshTextDimensions } from "./newElement";
import { relayoutStickyNotes } from "./stickyNote";
import { computeBoundTextPosition } from "./textElement";
import {
  isArrowElement,
  isStickyNoteElement,
  isTextElement,
} from "./typeChecks";

import type { FontFamily } from "@excalidraw/common";
import type { RenderEnvironment } from "./renderEnvironment";
import type {
  ExcalidrawElement,
  ExcalidrawTextElementWithContainer,
} from "./types";

export const applySceneTextFont = (
  elements: readonly ExcalidrawElement[],
  fontFamily: FontFamily,
  renderEnvironment?: RenderEnvironment,
): readonly ExcalidrawElement[] => {
  const needsFont = (element: ExcalidrawElement) =>
    !element.isDeleted &&
    isTextElement(element) &&
    element.fontFamily !== fontFamily;
  if (!elements.some(needsFont)) {
    return elements;
  }

  const elementsMap = arrayToMap(elements);
  const stickyLabelIds = new Set<string>();
  const updated = elements.map((element) => {
    if (!isTextElement(element) || !needsFont(element)) {
      return element;
    }
    const text = newElementWith(element, { fontFamily });
    const container = getContainerElement(text, elementsMap);
    if (isStickyNoteElement(container)) {
      stickyLabelIds.add(text.id);
      return text;
    }
    const layout = refreshTextDimensions(
      text,
      container,
      elementsMap,
      text.originalText,
      undefined,
      renderEnvironment,
    );
    if (
      layout &&
      container &&
      !isArrowElement(container) &&
      !text.shapeTextBox
    ) {
      return newElementWith(text, {
        ...layout,
        ...computeBoundTextPosition(
          container,
          { ...text, ...layout } as ExcalidrawTextElementWithContainer,
          elementsMap,
        ),
      });
    }
    if (
      layout &&
      !container &&
      text.autoResize &&
      text.textAlign === "center" &&
      text.verticalAlign === "middle"
    ) {
      return newElementWith(text, {
        ...layout,
        x: text.x + (element.width - layout.width) / 2,
        y: text.y + (element.height - layout.height) / 2,
      });
    }
    return layout ? newElementWith(text, layout) : text;
  });
  return relayoutStickyNotes(updated, stickyLabelIds, { renderEnvironment });
};
