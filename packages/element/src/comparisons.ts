import type { ElementOrToolType, ExcalidrawElement } from "./types";
export const hasBackground = (type: ElementOrToolType) =>
  type === "rectangle" ||
  type === "frame" ||
  type === "iframe" ||
  type === "ellipse" ||
  type === "diamond" ||
  type === "line" ||
  type === "freedraw";

export const hasFillStyle = (type: ElementOrToolType) =>
  hasBackground(type) && type !== "frame";

export const hasTextInk = (type: ElementOrToolType) => type === "text";

export const isShapeTextLabel = (element: ExcalidrawElement) =>
  element.type === "text" && !!element.shapeTextBox;

export const hasFixedTextInk = (element: ExcalidrawElement) =>
  hasTextInk(element.type) &&
  !isShapeTextLabel(element) &&
  element.customData?.preserveColors !== true;

export const hasStrokeColor = (type: ElementOrToolType) =>
  type === "rectangle" ||
  type === "frame" ||
  type === "ellipse" ||
  type === "diamond" ||
  type === "freedraw" ||
  type === "arrow" ||
  type === "line" ||
  type === "text";

export const hasStrokeWidth = (type: ElementOrToolType) =>
  type === "rectangle" ||
  type === "iframe" ||
  type === "ellipse" ||
  type === "diamond" ||
  type === "freedraw" ||
  type === "arrow" ||
  type === "line";

export const hasStrokeStyle = (type: ElementOrToolType) =>
  type === "rectangle" ||
  type === "iframe" ||
  type === "ellipse" ||
  type === "diamond" ||
  type === "arrow" ||
  type === "line";

export const hasRoughness = (type: ElementOrToolType) => hasStrokeStyle(type);

export const hasFreedrawMode = (type: ElementOrToolType) => type === "freedraw";

export const canChangeRoundness = (type: ElementOrToolType) =>
  type === "rectangle" ||
  type === "iframe" ||
  type === "line" ||
  type === "diamond" ||
  type === "image";

export const toolIsArrow = (type: ElementOrToolType) => type === "arrow";

export const canHaveArrowheads = (type: ElementOrToolType) => type === "arrow";
