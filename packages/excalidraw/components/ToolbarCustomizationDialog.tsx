import { t } from "../i18n";
import {
  CUSTOMIZABLE_TOOLBAR_TOOLS,
  getDefaultMoreTools,
  getPrimarySelectionTool,
  isToolbarToolAvailable,
} from "../toolbarPreferences";

import {
  useApp,
  useExcalidrawAppState,
  useExcalidrawSetAppState,
  useStylesPanelMode,
} from "./App.context";
import { Dialog } from "./Dialog";
import { FilledButton } from "./FilledButton";
import { getToolbarToolIcon, getToolbarToolLabel } from "./Tools";

export const ToolbarCustomizationDialog = () => {
  const app = useApp();
  const appState = useExcalidrawAppState();
  const { toolbarHiddenTools, toolbarPinnedTools } = appState;
  const setAppState = useExcalidrawSetAppState();
  const mode = useStylesPanelMode();
  const close = () => setAppState({ openDialog: null });
  const defaultMoreTools = getDefaultMoreTools(
    mode,
    getPrimarySelectionTool(appState),
  );
  const tools = CUSTOMIZABLE_TOOLBAR_TOOLS.filter((type) =>
    isToolbarToolAvailable(app, type),
  );

  return (
    <Dialog
      title={t("toolBar.customizeToolbar")}
      size="small"
      onCloseRequest={close}
    >
      <fieldset className="ToolbarCustomization">
        <legend>{t("toolBar.moveToExtraTools")}</legend>
        <div className="ToolbarCustomization__tools">
          {tools.map((type) => (
            <label key={type}>
              <input
                type="checkbox"
                checked={
                  toolbarHiddenTools.includes(type) ||
                  (defaultMoreTools.includes(type) &&
                    !toolbarPinnedTools.includes(type))
                }
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setAppState(({ toolbarHiddenTools, toolbarPinnedTools }) => ({
                    toolbarHiddenTools: checked
                      ? [...toolbarHiddenTools, type]
                      : toolbarHiddenTools.filter((tool) => tool !== type),
                    toolbarPinnedTools: checked
                      ? toolbarPinnedTools.filter((tool) => tool !== type)
                      : [...toolbarPinnedTools, type],
                  }));
                }}
              />
              <span aria-hidden="true">{getToolbarToolIcon(type)}</span>
              {getToolbarToolLabel(type)}
            </label>
          ))}
        </div>
      </fieldset>
      <FilledButton onClick={close}>{t("buttons.done")}</FilledButton>
    </Dialog>
  );
};
