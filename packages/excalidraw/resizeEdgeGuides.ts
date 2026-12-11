import {
  getCommonBounds,
  getElementAbsoluteCoords,
  getVisibleAndNonSelectedElements,
  isBoundToContainer,
  isLinearElement,
  isTextElement,
} from "@excalidraw/element";
import { pointFrom, type GlobalPoint } from "@excalidraw/math";

import { getSnapDistance, isSnappingEnabled } from "./snapping";

import type { Bounds } from "@excalidraw/common";
import type { TransformHandleDirection } from "@excalidraw/element";
import type {
  ElementsMap,
  NonDeletedExcalidrawElement,
} from "@excalidraw/element/types";

import type { EdgeSnapLine } from "./snapping";
import type { AppClassProperties, KeyboardModifiersObject } from "./types";

const QUARTER_TURN = Math.PI / 2;
const GUIDE_REACH_PX = 180;
const GUIDE_EXTENSION_PX = 10;

type ResizeGuideReferences = {
  bounds: Bounds[];
  angle: number;
};

const getParallelBounds = (
  element: NonDeletedExcalidrawElement,
  angle: number,
  elementsMap: ElementsMap,
): Bounds | null => {
  const turns = (element.angle - angle) / QUARTER_TURN;
  const nearestTurn = Math.round(turns);
  if (Math.abs(turns - nearestTurn) > 0.001) {
    return null;
  }
  const [x1, y1, x2, y2, cx, cy] = getElementAbsoluteCoords(
    element,
    elementsMap,
  );
  const horizontal = nearestTurn % 2 === 0;
  const width = (horizontal ? x2 - x1 : y2 - y1) / 2;
  const height = (horizontal ? y2 - y1 : x2 - x1) / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const x = cx * cos + cy * sin;
  const y = cy * cos - cx * sin;
  return [x - width, y - height, x + width, y + height];
};

export const getResizeGuideReferences = (
  app: AppClassProperties,
  selected: readonly NonDeletedExcalidrawElement[],
  event: KeyboardModifiersObject,
): ResizeGuideReferences | null => {
  if (
    !app.state.objectsSnapModeEnabled ||
    !isSnappingEnabled({ event, app, selectedElements: selected })
  ) {
    return null;
  }
  if (
    selected.length === 0 ||
    (selected.length === 1 &&
      (isLinearElement(selected[0]) || isTextElement(selected[0])))
  ) {
    return null;
  }
  const angle = selected.length === 1 ? selected[0].angle : 0;
  const elementsMap = app.scene.getNonDeletedElementsMap();
  const bounds: Bounds[] = [];
  for (const reference of getVisibleAndNonSelectedElements(
    app.scene.getNonDeletedElements(),
    selected,
    app.state,
    elementsMap,
  )) {
    if (
      isBoundToContainer(reference) ||
      isTextElement(reference) ||
      isLinearElement(reference) ||
      reference.type === "freedraw"
    ) {
      continue;
    }
    const edges = getParallelBounds(reference, angle, elementsMap);
    if (edges) {
      bounds.push(edges);
    }
  }
  return { angle, bounds };
};

export const getResizeEdgeGuides = (
  references: ResizeGuideReferences,
  selected: readonly NonDeletedExcalidrawElement[],
  elementsMap: ElementsMap,
  handle: TransformHandleDirection,
  zoom: number,
): EdgeSnapLine[] => {
  const { angle, bounds } = references;
  const selection =
    selected.length === 1
      ? getParallelBounds(selected[0], angle, elementsMap)
      : getCommonBounds(selected);
  if (!selection || !bounds.length) {
    return [];
  }

  const proximity = getSnapDistance(zoom);
  const reach = GUIDE_REACH_PX / zoom;
  const extension = GUIDE_EXTENSION_PX / zoom;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const toScene = (x: number, y: number) =>
    pointFrom<GlobalPoint>(x * cos - y * sin, x * sin + y * cos);

  const guides: EdgeSnapLine[] = [];
  for (const axis of [0, 1] as const) {
    const startSide = axis === 0 ? "w" : "n";
    const endSide = axis === 0 ? "e" : "s";
    if (!handle.includes(startSide) && !handle.includes(endSide)) {
      continue;
    }
    const side = selection[axis + (handle.includes(endSide) ? 2 : 0)];
    const other = axis === 0 ? 1 : 0;
    const from = selection[other];
    const to = selection[other + 2];
    let best:
      | {
          side: number;
          start: number;
          end: number;
          distance: number;
          gap: number;
        }
      | undefined;
    for (const boundsOfReference of bounds) {
      const start = boundsOfReference[other];
      const end = boundsOfReference[other + 2];
      const gap = Math.max(0, from - end, start - to);
      if (gap > reach) {
        continue;
      }
      const startSide = boundsOfReference[axis];
      const endSide = boundsOfReference[axis + 2];
      const startDistance = Math.abs(startSide - side);
      const endDistance = Math.abs(endSide - side);
      const distance = Math.min(startDistance, endDistance);
      if (
        distance <= proximity &&
        (!best ||
          distance < best.distance ||
          (distance === best.distance && gap < best.gap))
      ) {
        best = {
          side: startDistance <= endDistance ? startSide : endSide,
          start,
          end,
          distance,
          gap,
        };
      }
    }
    if (best) {
      const start = Math.min(from, best.start) - extension;
      const end = Math.max(to, best.end) + extension;
      guides.push({
        type: "edge",
        points:
          axis === 0
            ? [toScene(best.side, start), toScene(best.side, end)]
            : [toScene(start, best.side), toScene(end, best.side)],
      });
    }
  }
  return guides;
};
