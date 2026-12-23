import { isTransparent } from "@excalidraw/common";
import {
  lineSegment,
  lineSegmentPointAt,
  pointFrom,
  pointOnLineSegment,
  pointRotateRads,
} from "@excalidraw/math";

import type { GlobalPoint, LineSegment } from "@excalidraw/math";

import { elementCenterPoint, getElementLineSegments } from "./bounds";
import { newElementWith } from "./mutateElement";
import { supportsIndependentBackground } from "./shape";
import { isLineElement, isValidPolygon } from "./typeChecks";

import type { ExcalidrawElement } from "./types";

const OUTLINE_TOLERANCE = 0.05;

const outlineMatches = (
  from: readonly LineSegment<GlobalPoint>[],
  to: readonly LineSegment<GlobalPoint>[],
) =>
  from.every((segment) =>
    [segment[0], lineSegmentPointAt(segment, 0.5), segment[1]].every((point) =>
      to.some((edge) => pointOnLineSegment(point, edge, OUTLINE_TOLERANCE)),
    ),
  );

/** Migrate matching fill polygons from older files into the shape's background. */
export function mergeLegacyShapeFills<T extends ExcalidrawElement>(
  elements: readonly T[],
): readonly T[];
export function mergeLegacyShapeFills(
  elements: readonly ExcalidrawElement[],
): readonly ExcalidrawElement[] {
  let migrated: ExcalidrawElement[] | undefined;
  for (let i = 1; i < elements.length; i++) {
    const owner = elements[i];
    const paint = elements[i - 1];
    if (
      owner.isDeleted ||
      !supportsIndependentBackground(owner) ||
      !isTransparent(owner.backgroundColor) ||
      paint.isDeleted ||
      !isLineElement(paint) ||
      !paint.polygon ||
      !isValidPolygon(paint.points) ||
      paint.opacity === 0 ||
      isTransparent(paint.backgroundColor) ||
      !isTransparent(paint.strokeColor) ||
      paint.link ||
      paint.customData ||
      paint.boundElements?.length ||
      paint.locked ||
      paint.frameId !== owner.frameId ||
      paint.groupIds.length !== owner.groupIds.length ||
      !paint.groupIds.every((id, index) => id === owner.groupIds[index])
    ) {
      continue;
    }

    const elementsMap = new Map([[owner.id, owner]]);
    const center = elementCenterPoint(paint, elementsMap);
    const ring = paint.points.map(([x, y]) =>
      pointRotateRads(
        pointFrom<GlobalPoint>(paint.x + x, paint.y + y),
        center,
        paint.angle,
      ),
    );
    const paintOutline = ring.map((point, index) =>
      lineSegment(point, ring[(index + 1) % ring.length]),
    );
    const ownerOutline = getElementLineSegments(owner, elementsMap);
    if (
      !ownerOutline.length ||
      !outlineMatches(paintOutline, ownerOutline) ||
      !outlineMatches(ownerOutline, paintOutline)
    ) {
      continue;
    }

    migrated ??= [...elements];
    migrated[i - 1] = newElementWith(paint, { isDeleted: true });
    migrated[i] = newElementWith(owner, {
      backgroundColor: paint.backgroundColor,
      fillStyle: paint.fillStyle,
      backgroundOpacity: paint.opacity,
    });
  }
  return migrated ?? elements;
}
