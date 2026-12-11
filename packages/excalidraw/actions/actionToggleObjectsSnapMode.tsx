import { CODES, KEYS } from "@excalidraw/common";

import { CaptureUpdateAction } from "@excalidraw/history";
import { snapExistingElbowBindingsToEdges } from "@excalidraw/element";

import { magnetIcon } from "../components/icons";

import { register } from "./register";

export const actionToggleObjectsSnapMode = register({
  name: "objectsSnapMode",
  label: "buttons.objectsSnapMode",
  icon: magnetIcon,
  viewMode: false,
  trackEvent: {
    category: "canvas",
    predicate: (appState) => !appState.objectsSnapModeEnabled,
  },
  perform(elements, appState, _, app) {
    const objectsSnapModeEnabled = !this.checked!(appState);
    const nextElements =
      objectsSnapModeEnabled && app.props.UIOptions.shapeTextOnly
        ? snapExistingElbowBindingsToEdges(elements, appState.zoom)
        : elements;
    return {
      elements: nextElements === elements ? undefined : nextElements,
      appState: {
        ...appState,
        objectsSnapModeEnabled,
        ...(objectsSnapModeEnabled && { gridSnapEnabled: false }),
      },
      captureUpdate:
        nextElements === elements
          ? CaptureUpdateAction.EVENTUALLY
          : CaptureUpdateAction.IMMEDIATELY,
    };
  },
  checked: (appState) => appState.objectsSnapModeEnabled,
  predicate: (elements, appState, appProps) => {
    return typeof appProps.objectsSnapModeEnabled === "undefined";
  },
  keyTest: (event) =>
    !event[KEYS.CTRL_OR_CMD] && event.altKey && event.code === CODES.S,
});
