import { CaptureUpdateAction } from "@excalidraw/history";

import { pencilIcon } from "../components/icons";
import { getEditableFormula } from "../data/formula";

import type { Action } from "./types";

export const editFormulaAction = (elementId: string): Action => ({
  name: "editFormula",
  label: "formula.edit",
  icon: pencilIcon,
  trackEvent: false,
  perform: (_elements, state, _data, app) => {
    if (
      state.viewModeEnabled ||
      !getEditableFormula(app.scene.getNonDeletedElement(elementId))
    ) {
      return false;
    }
    return {
      appState: {
        openDialog: { name: "editFormula", elementId },
        viewModeEnabled: state.viewModeEnabled,
        zenModeEnabled: state.zenModeEnabled,
        theme: state.theme,
      },
      captureUpdate: CaptureUpdateAction.NEVER,
    };
  },
});
