import { CODES, KEYS, isArrowKey, matchKey } from "@excalidraw/common";

import { getShortcutKey } from "./shortcut";

import type { ActionName } from "./actions/types";

const essentialActions = new Set<ActionName>([
  "deselect",
  "finalize",
  "deleteSelectedElements",
  "selectAll",
  "loadScene",
  "saveToActiveFile",
  "saveFileToDisk",
  "searchMenu",
  "undo",
  "redo",
  "zoomIn",
  "zoomOut",
  "resetZoom",
]);

const navigationKeys = new Set<string>([
  KEYS.ESCAPE,
  KEYS.ENTER,
  KEYS.DELETE,
  KEYS.BACKSPACE,
  KEYS.TAB,
  KEYS.PAGE_UP,
  KEYS.PAGE_DOWN,
]);

const modifiers = new Set<string>([KEYS.SHIFT, KEYS.ALT, "Control", "Meta"]);
const commonControlKeys = new Set<string>([
  KEYS.A,
  KEYS.C,
  KEYS.F,
  KEYS.O,
  KEYS.S,
  KEYS.V,
]);

export const isEssentialAction = (action: ActionName) =>
  essentialActions.has(action);

export const isEssentialEditorKey = (
  event: KeyboardEvent | React.KeyboardEvent,
) => {
  if (modifiers.has(event.key)) {
    return true;
  }
  if (event.altKey) {
    return false;
  }
  if (!event.ctrlKey && !event.metaKey) {
    return navigationKeys.has(event.key) || isArrowKey(event.key);
  }
  if (!event[KEYS.CTRL_OR_CMD]) {
    return false;
  }

  const key = event.key.toLowerCase();
  if (matchKey(event, KEYS.Z)) {
    return true;
  }
  if (event.shiftKey) {
    return key === KEYS.S || key === KEYS.V || key === "+";
  }
  return (
    commonControlKeys.has(key) ||
    matchKey(event, KEYS.Y) ||
    event.code === CODES.EQUAL ||
    event.code === CODES.MINUS ||
    event.code === CODES.ZERO ||
    event.code === CODES.NUM_ADD ||
    event.code === CODES.NUM_SUBTRACT ||
    event.code === CODES.NUM_ZERO ||
    ["+", "=", "-", "0"].includes(key)
  );
};

const essentialLabels = [
  "Delete",
  "CtrlOrCmd+A",
  "CtrlOrCmd+C",
  "CtrlOrCmd+V",
  "CtrlOrCmd+F",
  "CtrlOrCmd+O",
  "CtrlOrCmd+S",
  "CtrlOrCmd+Shift+S",
  "CtrlOrCmd+Z",
  "CtrlOrCmd+Shift+Z",
  "CtrlOrCmd+Y",
  "CtrlOrCmd+0",
  "CtrlOrCmd++",
  "CtrlOrCmd+-",
];

export const isEssentialShortcutLabel = (label: string) =>
  essentialLabels.some((shortcut) => getShortcutKey(shortcut) === label);
