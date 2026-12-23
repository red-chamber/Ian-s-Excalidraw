import clsx from "clsx";
import { useState } from "react";

import { trackEvent } from "../analytics";
import { useTunnels } from "../context/tunnels";
import { t } from "../i18n";
import { isToolbarToolAvailable } from "../toolbarPreferences";

import { useEditorInterface, useExcalidrawSetAppState } from "./App.context";
import DropdownMenu from "./dropdownMenu/DropdownMenu";
import { DotsIcon, settingsIcon } from "./icons";
import {
  getToolbarToolIcon,
  getToolbarToolLabel,
  getToolLetter,
  TOOLS,
} from "./Tools";
import { isToolButtonDisabled } from "./toolButtons";

import type { CustomizableToolbarTool } from "../toolbarPreferences";
import type { AppClassProperties, UIAppState } from "../types";

export const ExtraToolsDropdown = ({
  app,
  activeTool,
  tools,
}: {
  app: AppClassProperties;
  activeTool: UIAppState["activeTool"];
  tools: readonly CustomizableToolbarTool[];
}) => {
  const [open, setOpen] = useState(false);
  const isPhone = useEditorInterface().formFactor === "phone";
  const setAppState = useExcalidrawSetAppState();
  const { TTDDialogTriggerTunnel } = useTunnels();

  const menuTools = [...new Set(tools)].filter((type) =>
    isToolbarToolAvailable(app, type),
  );
  const toolSelected = menuTools.find((type) => type === activeTool.type);
  const renderTool = (type: CustomizableToolbarTool) => (
    <DropdownMenu.Item
      key={type}
      onSelect={() => {
        if (type === "mermaid") {
          app.setOpenDialog({ name: "ttd", tab: "mermaid" });
        } else if (type === "table") {
          app.setOpenDialog({ name: "insertTable" });
        } else if (type === "magicframe") {
          app.onMagicframeToolSelect();
        } else if (activeTool.type !== type) {
          trackEvent("toolbar", type, "ui");
          app.setActiveTool({ type });
        } else if (type === "image") {
          app.setActiveTool({ type });
        } else if (type === "lasso") {
          app.setActiveTool({ type: "selection" });
        }
      }}
      icon={<>{getToolbarToolIcon(type)}</>}
      shortcut={
        app.props.UIOptions.essentialShortcutsOnly ||
        type === "mermaid" ||
        type === "table" ||
        type === "magicframe"
          ? undefined
          : getToolLetter(type) || TOOLS[type].numericKey
      }
      data-testid={`toolbar-${type}`}
      selected={activeTool.type === type}
      disabled={
        type === "table"
          ? !app.isInteractionEnabled() || app.state.viewModeEnabled
          : type !== "mermaid" && isToolButtonDisabled(app, type)
      }
      badge={
        type === "magicframe" && (
          <DropdownMenu.Item.Badge>AI</DropdownMenu.Item.Badge>
        )
      }
    >
      {getToolbarToolLabel(type)}
    </DropdownMenu.Item>
  );

  return (
    <DropdownMenu open={open}>
      <DropdownMenu.Trigger
        className={clsx("App-toolbar__extra-tools-trigger", {
          "App-toolbar__extra-tools-trigger--mobile": isPhone,
          "App-toolbar__extra-tools-trigger--selected":
            !!toolSelected || (isPhone && open),
        })}
        onToggle={() => {
          setOpen(!open);
          setAppState({ openMenu: null, openPopup: null });
        }}
        title={t("toolBar.extraTools")}
      >
        {toolSelected ? getToolbarToolIcon(toolSelected) : DotsIcon}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        onClickOutside={() => setOpen(false)}
        onSelect={() => setOpen(false)}
        className="App-toolbar__extra-tools-dropdown"
        align={isPhone ? "start" : "end"}
      >
        <DropdownMenu.Item
          onSelect={() => app.setOpenDialog({ name: "customizeToolbar" })}
          icon={settingsIcon}
        >
          {t("toolBar.customizeToolbar")}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        {menuTools.map(renderTool)}
        {app.props.aiEnabled !== false && <TTDDialogTriggerTunnel.Out />}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
