import { isShapeTextContainer, isTableElement } from "@excalidraw/element";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

export const ELEMENT_SELECTION_SIDEBAR = "element-selection";

export const getElementSelectionSidebarWidth = (
  requested: number,
  available: number,
) =>
  Math.min(
    Math.max(
      160,
      Math.min(620, available - 16, Math.max(320, available * 0.7)),
    ),
    Math.max(240, Number.isFinite(requested) ? requested : 360),
  );

const displayIds = new WeakMap<
  readonly NonDeletedExcalidrawElement[],
  ReadonlyMap<string, string>
>();

/** Display IDs follow scene order within each type. Selection uses scene IDs. */
export const getElementDisplayIds = (
  elements: readonly NonDeletedExcalidrawElement[],
) => {
  const cached = displayIds.get(elements);
  if (cached) {
    return cached;
  }

  const counts = new Map<string, number>();
  const ids = new Map<string, string>();
  for (const element of elements) {
    const prefix = isTableElement(element)
      ? "table"
      : isShapeTextContainer(element)
      ? "card"
      : element.type;
    const count = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, count);
    ids.set(element.id, `${prefix}-${count}`);
  }
  displayIds.set(elements, ids);
  return ids;
};
