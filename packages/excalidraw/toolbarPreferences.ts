import type { StylesPanelMode } from "@excalidraw/common";

import type { AppClassProperties } from "./types";

export const CUSTOMIZABLE_TOOLBAR_TOOLS = [
  "lasso",
  "rectangle",
  "diamond",
  "ellipse",
  "arrow",
  "line",
  "freedraw",
  "text",
  "eraser",
  "image",
  "frame",
  "table",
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

export const getDefaultMoreTools = (
  mode: StylesPanelMode,
): readonly CustomizableToolbarTool[] => [
  ...(mode === "mobile" ? [] : (["image", "frame"] as const)),
  "table",
  "mermaid",
  "magicframe",
];

export const isToolbarToolAvailable = (
  app: AppClassProperties,
  type: CustomizableToolbarTool,
) => {
  if (type === "table") {
    return !!app.props.UIOptions.shapeTextOnly;
  }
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
