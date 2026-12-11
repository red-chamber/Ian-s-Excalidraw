import { CODES, KEYS } from "@excalidraw/common";

import { CaptureUpdateAction } from "@excalidraw/history";

import { gridIcon } from "../components/icons";
import { isGridModeEnabled } from "../snapping";

import { register } from "./register";

export const actionToggleGridMode = register({
  name: "gridMode",
  icon: gridIcon,
  keywords: ["snap"],
  label: "labels.toggleGrid",
  viewMode: true,
  trackEvent: {
    category: "canvas",
    predicate: (appState) => appState.gridModeEnabled,
  },
  perform(elements, appState) {
    return {
      appState: {
        ...appState,
        gridModeEnabled: !this.checked!(appState),
      },
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    };
  },
  checked: (appState) => appState.gridModeEnabled,
  predicate: (element, appState, props) => {
    return props.gridModeEnabled === undefined;
  },
  keyTest: (event) => event[KEYS.CTRL_OR_CMD] && event.code === CODES.QUOTE,
});

export const actionToggleGridSnap = register({
  name: "gridSnap",
  label: "labels.snapToGrid",
  trackEvent: false,
  viewMode: true,
  checked: (appState) =>
    appState.gridSnapEnabled && !appState.objectsSnapModeEnabled,
  predicate: (_elements, _appState, props, app) =>
    isGridModeEnabled(app) && props.objectsSnapModeEnabled !== true,
  perform(_elements, appState) {
    const gridSnapEnabled = !this.checked!(appState);
    return {
      appState: {
        gridSnapEnabled,
        ...(gridSnapEnabled && { objectsSnapModeEnabled: false }),
      },
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    };
  },
});
