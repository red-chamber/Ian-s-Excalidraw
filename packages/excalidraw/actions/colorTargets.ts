import {
  DEFAULT_ELEMENT_BACKGROUND_COLOR_PALETTE,
  DEFAULT_ELEMENT_BACKGROUND_PICKS,
  DEFAULT_ELEMENT_STROKE_COLOR_PALETTE,
  DEFAULT_ELEMENT_STROKE_PICKS,
} from "@excalidraw/common";

import type { AppState } from "../types";

export type ColorProperty = "strokeColor" | "backgroundColor";

const strokeTarget = {
  key: "currentItemStrokeColor",
  palette: DEFAULT_ELEMENT_STROKE_COLOR_PALETTE,
  topPicks: DEFAULT_ELEMENT_STROKE_PICKS,
  customizableTopPicks: "elementStroke",
} as const;

const backgroundTarget = {
  key: "currentItemBackgroundColor",
  palette: DEFAULT_ELEMENT_BACKGROUND_COLOR_PALETTE,
  topPicks: DEFAULT_ELEMENT_BACKGROUND_PICKS,
  customizableTopPicks: "elementBackground",
} as const;

export const resolveColorTarget = (property: ColorProperty) =>
  property === "strokeColor" ? strokeTarget : backgroundTarget;

export const getColorTargetAppStateUpdates = (
  property: ColorProperty,
  color: string,
): Partial<
  Pick<AppState, "currentItemStrokeColor" | "currentItemBackgroundColor">
> => ({ [resolveColorTarget(property).key]: color });
