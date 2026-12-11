import clsx from "clsx";

import { t } from "../i18n";
import {
  CUSTOMIZABLE_TOOLBAR_TOOLS,
  getDefaultMoreTools,
  getPrimarySelectionTool,
  isToolbarToolAvailable,
} from "../toolbarPreferences";

import { useEditorInterface, useStylesPanelMode } from "./App.context";
import { ExtraToolsDropdown } from "./ExtraToolsDropdown";
import { ElementSelectionModeButton } from "./ElementSelectionSidebar";
import { HintViewer } from "./HintViewer";
import { Island } from "./Island";
import { LockButton } from "./LockButton";
import { PenModeButton } from "./PenModeButton";
import Stack from "./Stack";
import {
  ArrowToolButton,
  DiamondToolButton,
  EllipseToolButton,
  EraserToolButton,
  FreedrawToolPopover,
  FreedrawToolButton,
  HandToolButton,
  LassoToolButton,
  LineToolButton,
  RectangleToolButton,
  SelectionToolButton,
  SelectionToolPopover,
  StickyNoteToolButton,
  TextToolButton,
  ToolbarToolButton,
} from "./Tools";

import type { CustomizableToolbarTool } from "../toolbarPreferences";
import type { AppClassProperties, AppState, UIAppState } from "../types";

/** The main (desktop/tablet) toolbar island. */
export const Toolbar = ({
  app,
  appState,
  setAppState,
  onPenModeToggle,
  onLockToggle,
  heading,
  foldedTools,
  extraToolbarTools,
}: {
  app: AppClassProperties;
  appState: UIAppState;
  setAppState: React.Component<any, AppState>["setState"];
  onPenModeToggle: AppClassProperties["togglePenMode"];
  onLockToggle: () => void;
  heading: React.ReactNode;
  foldedTools: readonly CustomizableToolbarTool[];
  extraToolbarTools: readonly CustomizableToolbarTool[];
}) => {
  const editorInterface = useEditorInterface();
  const mode = useStylesPanelMode();
  const isCompactStylesPanel = mode === "compact";
  const { activeTool, toolbarHiddenTools, toolbarPinnedTools } = appState;
  const toolProps = { app, activeTool };

  const shown = (type: CustomizableToolbarTool) =>
    !toolbarHiddenTools.includes(type) && isToolbarToolAvailable(app, type);
  const fits = (type: CustomizableToolbarTool) => !foldedTools.includes(type);
  const shows = (type: CustomizableToolbarTool) => shown(type) && fits(type);
  const primarySelectionTool = getPrimarySelectionTool(appState);
  const visibleExtraTools = extraToolbarTools.filter(fits);
  const showAutoshapeInGroup =
    isCompactStylesPanel && shows("autoshape") && fits("freedraw");
  const moreTools = [
    ...CUSTOMIZABLE_TOOLBAR_TOOLS.filter((type) => !shows(type)),
    ...getDefaultMoreTools(mode, primarySelectionTool).filter(
      (type) => !visibleExtraTools.includes(type),
    ),
    ...(isCompactStylesPanel &&
    (!showAutoshapeInGroup || !toolbarPinnedTools.includes("autoshape"))
      ? ["autoshape" as const]
      : []),
  ];

  return (
    <Island
      padding={1}
      className={clsx("App-toolbar", {
        "zen-mode": appState.zenModeEnabled,
        "App-toolbar--compact": isCompactStylesPanel,
      })}
      data-viewport-ui="top"
    >
      <HintViewer
        appState={appState}
        isMobile={editorInterface.formFactor === "phone"}
        editorInterface={editorInterface}
        app={app}
      />
      {heading}
      <Stack.Row gap={isCompactStylesPanel ? 0.5 : 1}>
        {/* In compact UI pen mode is rendered below the compact actions menu. */}
        {!isCompactStylesPanel && (
          <PenModeButton
            checked={appState.penMode}
            onChange={() => onPenModeToggle(null)}
            title={t("toolBar.penMode")}
            penDetected={appState.penDetected}
          />
        )}
        {app.props.activeTool == null && (
          <>
            <LockButton
              checked={activeTool.locked}
              onChange={onLockToggle}
              title={t("toolBar.lock")}
            />
            <div
              className="App-toolbar__divider"
              style={{ marginRight: "0.25rem" }}
            />
          </>
        )}

        {shown("hand") && <HandToolButton {...toolProps} hideKeyBinding />}
        {isCompactStylesPanel ? (
          <SelectionToolPopover {...toolProps} setAppState={setAppState} />
        ) : primarySelectionTool === "lasso" ? (
          <LassoToolButton {...toolProps} />
        ) : primarySelectionTool === "selection" ? (
          <SelectionToolButton {...toolProps} />
        ) : null}
        {app.props.UIOptions.shapeTextOnly && <ElementSelectionModeButton />}
        {shows("rectangle") && <RectangleToolButton {...toolProps} />}
        {shows("diamond") && <DiamondToolButton {...toolProps} />}
        {shows("ellipse") && <EllipseToolButton {...toolProps} />}
        {shows("arrow") && <ArrowToolButton {...toolProps} />}
        {shows("line") && <LineToolButton {...toolProps} />}
        {fits("freedraw") &&
          (isCompactStylesPanel ? (
            <FreedrawToolPopover {...toolProps} />
          ) : (
            shown("freedraw") && <FreedrawToolButton {...toolProps} />
          ))}
        {shows("text") && <TextToolButton {...toolProps} />}
        {shows("stickynote") && <StickyNoteToolButton {...toolProps} />}
        {shows("eraser") && <EraserToolButton {...toolProps} />}
        {visibleExtraTools.map((type) => (
          <ToolbarToolButton key={type} type={type} {...toolProps} />
        ))}

        <div
          className="App-toolbar__divider"
          style={{ marginLeft: "0.25rem" }}
        />

        <ExtraToolsDropdown
          app={app}
          activeTool={activeTool}
          tools={moreTools}
          alsoOnToolbar={showAutoshapeInGroup ? ["autoshape"] : []}
        />
      </Stack.Row>
    </Island>
  );
};
