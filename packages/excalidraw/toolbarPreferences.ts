import type { StylesPanelMode } from "@excalidraw/common";

import type { AppClassProperties, AppState } from "./types";

export const CUSTOMIZABLE_TOOLBAR_TOOLS = [
  "hand",
  "selection",
  "lasso",
  "rectangle",
  "diamond",
  "ellipse",
  "arrow",
  "line",
  "freedraw",
  "autoshape",
  "text",
  "stickynote",
  "eraser",
  "image",
  "frame",
  "embeddable",
  "laser",
  "bucketfill",
  "mermaid",
  "magicframe",
] as const;

export type CustomizableToolbarTool = typeof CUSTOMIZABLE_TOOLBAR_TOOLS[number];

export const restoreToolbarTools = (
  value: unknown,
): readonly CustomizableToolbarTool[] => {
  const tools = new Set(Array.isArray(value) ? value : []);
  return CUSTOMIZABLE_TOOLBAR_TOOLS.filter((type) => tools.has(type));
};

export const getPrimarySelectionTool = ({
  preferredSelectionTool,
  toolbarHiddenTools,
}: Pick<AppState, "preferredSelectionTool" | "toolbarHiddenTools">) => {
  const preferred = preferredSelectionTool.type;
  const other = preferred === "selection" ? "lasso" : "selection";
  return !toolbarHiddenTools.includes(preferred)
    ? preferred
    : !toolbarHiddenTools.includes(other)
    ? other
    : null;
};

export const getDefaultMoreTools = (
  mode: StylesPanelMode,
  primarySelectionTool: "selection" | "lasso" | null,
): readonly CustomizableToolbarTool[] => [
  ...(mode !== "mobile"
    ? (["image", "frame"] as const)
    : (["stickynote"] as const)),
  "embeddable",
  ...(mode === "full" ? (["autoshape"] as const) : []),
  "laser",
  "bucketfill",
  ...(mode === "full"
    ? ([primarySelectionTool === "lasso" ? "selection" : "lasso"] as const)
    : []),
  "mermaid",
  "magicframe",
];

export const isToolbarToolAvailable = (
  app: AppClassProperties,
  type: CustomizableToolbarTool,
) => {
  if (type === "text" && app.props.UIOptions.shapeTextOnly) {
    return false;
  }
  if (type === "image") {
    return app.props.UIOptions.tools?.image !== false;
  }
  if (type === "magicframe") {
    return app.props.aiEnabled !== false && !!app.plugins.diagramToCode;
  }
  return true;
};
