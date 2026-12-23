import { CURSOR_TYPE, KEYS, MIME_TYPES, THEME } from "@excalidraw/common";
import { radiansToDegrees, type Radians } from "@excalidraw/math";

import { isEraserActive } from "../appState";

import type { AppState, DataURL } from "../types";
import type App from "./App";

const rotateCursorPath =
  "M4.1 14.1A8 8 0 0 1 19.9 14.1M21.1 9.8L19.9 14.1L15.7 12.4M2.9 9.8L4.1 14.1L8.3 12.4";

// how finely the rotate cursor is turned, in degrees
const ROTATE_CURSOR_STEP = 5;

/**
 * An arrow both ways around, for what's turned by dragging it (CSS has no
 * such cursor). Its outline has it show on light and dark canvases alike.
 *
 * @param angle the way to what's dragged from what it turns around, clockwise
 * from straight up: the arrow bends around the latter
 */
export const getRotateCursor = (angle: Radians) => {
  const degrees =
    Math.round(radiansToDegrees(angle) / ROTATE_CURSOR_STEP) *
    ROTATE_CURSOR_STEP;

  return `url("data:${MIME_TYPES.svg},${encodeURIComponent(
    `<svg viewBox="0 0 24 24" width="24" height="24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(${degrees} 12 12) translate(0 1)"><path stroke="#fff" stroke-width="4" d="${rotateCursorPath}"/><path stroke="#1b1b1f" stroke-width="1.6" d="${rotateCursorPath}"/></g></svg>`,
  )}") 12 12, ${CURSOR_TYPE.GRAB}`;
};

/**
 * Captures all cursor management for the interactive canvas.
 *
 * The canvas cursor is set exclusively imperatively, through this class —
 * never via inline styles or React-rendered `style.cursor`, which React
 * would rewrite on rerender whenever the computed value changes, clobbering
 * cursors set here.
 */
export class AppCursor {
  private toolCursorMemo: {
    canvas: HTMLCanvasElement;
    type: AppState["activeTool"]["type"];
    theme?: AppState["theme"];
  } | null = null;

  private eraserCanvasCache:
    | (HTMLCanvasElement & { theme?: AppState["theme"] })
    | null = null;
  private eraserPreviewDataURL: DataURL | null = null;

  constructor(private app: App) {}

  private get canvas() {
    return this.app.interactiveCanvas;
  }

  set = (cursor: string) => {
    // Hover and interaction cursors override the resting tool cursor. The
    // next applyForTool() must restore it even if the tool itself is unchanged.
    this.toolCursorMemo = null;
    if (this.canvas) {
      this.canvas.style.cursor = cursor;
    }
  };

  /**
   * Resets to the resting cursor — the cursor shown when no interaction or
   * hover affordance overrides it: the view-mode grab cursor when
   * drag-to-pan applies, the active tool's cursor otherwise.
   */
  reset = () => {
    if (
      this.app.state.viewModeEnabled &&
      !this.app.isActiveToolPointerCapturing()
    ) {
      if (this.app.isNavigationEnabled()) {
        this.set(CURSOR_TYPE.GRAB);
      } else {
        this.clear();
      }
    } else {
      this.applyForTool();
    }
  };

  /** applies the given tool's cursor (defaults to the active tool) */
  applyForTool = (
    activeTool: AppState["activeTool"] = this.app.state.activeTool,
  ) => {
    const canvas = this.canvas;
    if (!canvas) {
      return;
    }

    const theme =
      activeTool.type === "eraser" ? this.app.state.theme : undefined;
    const memo = this.toolCursorMemo;
    if (
      memo?.canvas === canvas &&
      memo.type === activeTool.type &&
      memo.theme === theme
    ) {
      return;
    }

    if (activeTool.type === "selection") {
      this.clear();
    } else if (isEraserActive({ activeTool })) {
      this.applyEraser();
    } else if (!["image", "custom"].includes(activeTool.type)) {
      this.set(CURSOR_TYPE.CROSSHAIR);
      // do nothing if image tool is selected which suggests there's
      // an image-preview set as the cursor
      // Ignore custom type as well and let host decide
    } else if (activeTool.type !== "image") {
      this.set(CURSOR_TYPE.AUTO);
    }

    this.toolCursorMemo = {
      canvas,
      type: activeTool.type,
      theme,
    };
  };

  /**
   * Re-runs the hover cursor logic at the last known pointer position by
   * re-dispatching a synthetic pointermove — for state changes that alter
   * what hovering means without the pointer moving (e.g. the tool reverting
   * to selection after an element is created). Mouse only: touch and pen
   * have no resting hover to restore.
   *
   * @param release the event that a gesture has just ended with, if that's
   * what the hover is refreshed after: it says which pointer it is, and
   * where. The last pointer to have moved is gone by otherwise, which may be
   * another one (a mouse from before a tap, or a finger from before a click)
   * at another place.
   */
  refreshHover = (
    release?: Readonly<{
      pointerType?: string;
      clientX: number;
      clientY: number;
    }>,
  ) => {
    const pointer =
      release ?? this.app.lastPointerMoveEvent ?? this.app.lastPointerUpEvent;

    if (!pointer || !this.canvas) {
      return;
    }

    const { pointerType } = pointer as PointerEvent;
    if (pointerType && pointerType !== "mouse") {
      return;
    }

    // jsdom has no PointerEvent; a MouseEvent of type "pointermove" walks
    // the identical dispatch path
    const EventConstructor =
      typeof PointerEvent !== "undefined" ? PointerEvent : MouseEvent;

    // with the modifiers held now, which the move would otherwise release
    const modifiers = this.app.modifiers.get();
    this.canvas.dispatchEvent(
      new EventConstructor("pointermove", {
        bubbles: true,
        cancelable: true,
        clientX: pointer.clientX,
        clientY: pointer.clientY,
        // (what's hit of the selection's handles depends on it)
        pointerType: "mouse",
        altKey: modifiers.alt,
        shiftKey: modifiers.shift,
        [KEYS.CTRL_OR_CMD]: modifiers.ctrlOrCmd,
      }),
    );
  };

  /** clears the inline cursor so the environment default (CSS) applies */
  private clear = () => {
    this.set("");
  };

  private applyEraser = () => {
    const cursorImageSizePx = 20;
    const theme = this.app.state.theme;

    if (!this.eraserCanvasCache || this.eraserCanvasCache.theme !== theme) {
      const isDarkTheme = theme === THEME.DARK;
      this.eraserCanvasCache = this.app.ownerDocument.createElement("canvas");
      this.eraserCanvasCache.theme = theme;
      this.eraserCanvasCache.height = cursorImageSizePx;
      this.eraserCanvasCache.width = cursorImageSizePx;
      const context = this.eraserCanvasCache.getContext("2d")!;
      context.lineWidth = 1;
      context.beginPath();
      context.arc(
        this.eraserCanvasCache.width / 2,
        this.eraserCanvasCache.height / 2,
        5,
        0,
        2 * Math.PI,
      );
      context.fillStyle = isDarkTheme ? "#000" : "#fff";
      context.fill();
      context.strokeStyle = isDarkTheme ? "#fff" : "#000";
      context.stroke();
      this.eraserPreviewDataURL = this.eraserCanvasCache.toDataURL(
        MIME_TYPES.svg,
      ) as DataURL;
    }

    this.set(
      `url(${this.eraserPreviewDataURL}) ${cursorImageSizePx / 2} ${
        cursorImageSizePx / 2
      }, auto`,
    );
  };
}
