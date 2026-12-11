import { useEffect, useState } from "react";

import { capitalizeString } from "@excalidraw/common";

import { t } from "../i18n";
import {
  CUSTOMIZABLE_TOOLBAR_TOOLS,
  getDefaultMoreTools,
  isToolbarToolAvailable,
} from "../toolbarPreferences";

import { ExtraToolsDropdown } from "./ExtraToolsDropdown";
import { ElementSelectionModeButton } from "./ElementSelectionSidebar";
import { ToolPopover } from "./ToolPopover";
import {
  EraserToolButton,
  FreedrawToolPopover,
  HandToolButton,
  SelectionToolPopover,
  ToolbarToolButton,
  TOOLS,
} from "./Tools";

import "./ToolIcon.scss";
import "./MobileToolbar.scss";

import type { CustomizableToolbarTool } from "../toolbarPreferences";
import type { AppClassProperties, UIAppState } from "../types";
import type { ToolbarToolType } from "./Tools";

const SHAPES = ["rectangle", "diamond", "ellipse"] as const;
const LINEAR_TOOLS = ["arrow", "line"] as const;
const RESPONSIVE_TOOLS = ["text", "image", "frame"] as const;

type MobileToolbarProps = {
  app: AppClassProperties;
  setAppState: React.Component<any, UIAppState>["setState"];
};

export const MobileToolbar = ({ app, setAppState }: MobileToolbarProps) => {
  const { activeTool, toolbarHiddenTools, toolbarPinnedTools } = app.state;
  const [lastShape, setLastShape] =
    useState<typeof SHAPES[number]>("rectangle");
  const [lastLinearTool, setLastLinearTool] =
    useState<typeof LINEAR_TOOLS[number]>("arrow");
  const [toolbarWidth, setToolbarWidth] = useState(0);

  useEffect(() => {
    const type = activeTool.type;
    if (type === "rectangle" || type === "diamond" || type === "ellipse") {
      setLastShape(type);
    }
    if (type === "arrow" || type === "line") {
      setLastLinearTool(type);
    }
  }, [activeTool.type]);

  const shown = (type: CustomizableToolbarTool) =>
    !toolbarHiddenTools.includes(type);
  const toOptions = <T extends ToolbarToolType>(types: readonly T[]) =>
    types.filter(shown).map((type) => ({
      type,
      icon: TOOLS[type].icon,
      title: capitalizeString(t(`toolBar.${type}`)),
      fillable: TOOLS[type].fillable,
    }));

  const shapeOptions = toOptions(SHAPES);
  const linearOptions = toOptions(LINEAR_TOOLS);
  const displayedShape =
    shapeOptions.find(({ type }) => type === lastShape) || shapeOptions[0];
  const displayedLinearTool =
    linearOptions.find(({ type }) => type === lastLinearTool) ||
    linearOptions[0];

  const buttonWidth = 36;
  const gap = 4;
  const baseSlots = [
    shown("hand"),
    shown("selection") || shown("lasso"),
    !!app.props.UIOptions.shapeTextOnly,
    shown("freedraw") || shown("autoshape"),
    shown("eraser"),
    !!displayedShape,
    !!displayedLinearTool,
    true, // More tools
  ].filter(Boolean).length;
  const remainingSlots =
    Math.floor((toolbarWidth + gap) / (buttonWidth + gap)) - baseSlots;
  const defaultMoreTools = getDefaultMoreTools("mobile", null);
  const eligibleResponsiveTools = [...RESPONSIVE_TOOLS, ...defaultMoreTools];
  const responsiveTools = [
    ...new Set([
      ...toolbarPinnedTools.filter((type) =>
        eligibleResponsiveTools.includes(type),
      ),
      ...RESPONSIVE_TOOLS,
    ]),
  ].filter((type) => shown(type) && isToolbarToolAvailable(app, type));
  const visibleResponsiveTools = responsiveTools.slice(
    0,
    Math.max(0, remainingSlots),
  );
  const moreTools = [
    ...CUSTOMIZABLE_TOOLBAR_TOOLS.filter((type) => !shown(type)),
    ...eligibleResponsiveTools.filter(
      (type) => !visibleResponsiveTools.includes(type),
    ),
    ...(!toolbarPinnedTools.includes("autoshape")
      ? ["autoshape" as const]
      : []),
  ];

  const toolProps = { app, activeTool };
  return (
    <div
      className="mobile-toolbar"
      ref={(div) => {
        if (div) {
          setToolbarWidth(div.getBoundingClientRect().width);
        }
      }}
    >
      {shown("hand") && <HandToolButton {...toolProps} hideKeyBinding />}
      <SelectionToolPopover {...toolProps} setAppState={setAppState} />
      {app.props.UIOptions.shapeTextOnly && <ElementSelectionModeButton />}
      <FreedrawToolPopover {...toolProps} />
      {shown("eraser") && <EraserToolButton {...toolProps} hideShortcut />}

      {displayedShape && (
        <ToolPopover
          app={app}
          options={shapeOptions}
          activeTool={activeTool}
          data-testid={
            shown("rectangle")
              ? "toolbar-rectangle"
              : `toolbar-${displayedShape.type}`
          }
          onToolChange={(type) => {
            if (
              type === "rectangle" ||
              type === "diamond" ||
              type === "ellipse"
            ) {
              setLastShape(type);
              app.setActiveTool({ type });
            }
          }}
          displayedOption={displayedShape}
        />
      )}

      {displayedLinearTool && (
        <ToolPopover
          app={app}
          options={linearOptions}
          activeTool={activeTool}
          data-testid={
            shown("arrow")
              ? "toolbar-arrow"
              : `toolbar-${displayedLinearTool.type}`
          }
          onToolChange={(type) => {
            if (type === "arrow" || type === "line") {
              setLastLinearTool(type);
              app.setActiveTool({ type });
            }
          }}
          displayedOption={displayedLinearTool}
        />
      )}

      {visibleResponsiveTools.map((type) => (
        <ToolbarToolButton key={type} type={type} {...toolProps} hideShortcut />
      ))}

      <ExtraToolsDropdown
        app={app}
        activeTool={activeTool}
        tools={moreTools}
        alsoOnToolbar={shown("autoshape") ? ["autoshape"] : []}
      />
    </div>
  );
};
