import {
  getContainerElement,
  fitShapeToText,
  hitElementItself,
  isSelectedViaGroup,
  isShapeTextContainer,
  isTableElement,
  isTextElement,
  loadMathTextForElements,
  updateBoundElements,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/history";
import { pointFrom } from "@excalidraw/math";

import {
  POINTER_BUTTON,
  TOUCH_CTX_MENU_TIMEOUT,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";

import {
  actionAddToLibrary,
  actionAlignBottom,
  actionAlignHorizontallyCentered,
  actionAlignLeft,
  actionAlignRight,
  actionAlignTop,
  actionAlignVerticallyCentered,
  actionBindText,
  actionBringForward,
  actionBringToFront,
  actionCopy,
  actionCopyAsPng,
  actionCopyAsSvg,
  actionCopyStyles,
  actionCut,
  actionDeleteSelected,
  actionDuplicateSelection,
  actionFlipHorizontal,
  actionFlipVertical,
  actionGroup,
  actionLink,
  actionPasteStyles,
  actionSelectAll,
  actionSendBackward,
  actionSendToBack,
  actionToggleArrowBinding,
  actionConvertToPieSlice,
  actionToggleCropEditor,
  actionToggleElementLock,
  actionToggleGridMode,
  actionToggleLinearEditor,
  actionToggleMidpointSnapping,
  actionToggleMinimap,
  actionToggleObjectsSnapMode,
  actionToggleStats,
  actionUnbindText,
  actionUngroup,
  copyText,
  distributeHorizontally,
  distributeVertically,
} from "../actions";
import { actionWrapTextInContainer } from "../actions/actionBoundText";
import { actionPaste } from "../actions/actionClipboard";
import { editFormulaAction } from "../actions/actionEditFormula";
import { actionCopyElementLink } from "../actions/actionElementLink";
import { actionUnlockAllElements } from "../actions/actionElementLock";
import {
  actionFindReplaceText,
  getSearchableText,
} from "../actions/actionFindReplaceText";
import {
  actionRemoveAllElementsFromFrame,
  actionSelectAllElementsInFrame,
  actionWrapSelectionInFrame,
} from "../actions/actionFrame";
import { actionTextAutoResize } from "../actions/actionTextAutoResize";
import { actionToggleViewMode } from "../actions/actionToggleViewMode";
import { trackEvent } from "../analytics";
import { getEditableFormula } from "../data/formula";

import { ContextMenu, CONTEXT_MENU_SEPARATOR } from "./ContextMenu";
import { arrangeIcon, pencilIcon } from "./icons";
import { getContextProperties } from "./ContextMenuProperties";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import type App from "./App";
import type { Action } from "../actions/types";
import type { ContextMenuItems } from "./ContextMenu";

type AppContextMenuDependencies = {
  getContainer: () => HTMLDivElement | null;
};

/**
 * The context menu of the canvas: what opens it (a right-click, or a
 * long-press on touch devices), the items it offers for the canvas or for
 * the elements under the pointer, and its rendering.
 */
export class AppContextMenu {
  constructor(
    private app: App,
    private dependencies: AppContextMenuDependencies,
  ) {}

  /** the timer of the long-press in progress */
  private touchTimeout = 0;
  /** whether the long-press in progress no longer opens the menu */
  private isLongPressInvalidated = false;

  handleCanvasContextMenu = (
    event: React.MouseEvent<HTMLElement | HTMLCanvasElement>,
  ) => {
    // Always suppress the native menu over the canvas.
    event.preventDefault();
    // a secondary-button press is a pan session: this event is not a click
    // when it comes with the press (macOS and Linux fire it on mousedown,
    // and the session opens the menu on release if no drag follows), nor
    // when it follows a release that was a drag
    if (this.app.pan.consumesContextMenuEvent(event.button)) {
      return;
    }
    this.open({
      clientX: event.clientX,
      clientY: event.clientY,
      button: event.button,
      pointerType:
        "pointerType" in event.nativeEvent
          ? (event.nativeEvent as PointerEvent).pointerType
          : undefined,
    });
  };

  /** opens the context menu for the element under the pointer, or the canvas */
  open = (pointer: {
    clientX: number;
    clientY: number;
    button?: number;
    pointerType?: string;
  }) => {
    // In non-interactive mode there is no menu, so the native one cannot be
    // mistaken for Excalidraw's own.
    if (!this.app.isInteractionEnabled()) {
      return;
    }

    if (
      (pointer.pointerType === "touch" ||
        (pointer.pointerType === "pen" &&
          // always allow if user uses a pen secondary button
          pointer.button !== POINTER_BUTTON.SECONDARY)) &&
      this.app.state.activeTool.type !==
        this.app.state.preferredSelectionTool.type
    ) {
      return;
    }

    const { x, y } = viewportCoordsToSceneCoords(pointer, this.app.state);
    const allHitElements = this.app
      .getElementsAtPosition(x, y, {
        includeLockedElements: true,
        includeBoundTextElement: this.app.props.UIOptions.shapeTextOnly,
      })
      .filter(
        (candidate) =>
          !isTextElement(candidate) ||
          !candidate.shapeTextBox ||
          hitElementItself({
            point: pointFrom(x, y),
            element: candidate,
            threshold: 0,
            elementsMap: this.app.scene.getNonDeletedElementsMap(),
          }),
      );
    const hitElement = this.app.getElementAtPosition(x, y, {
      preferSelected: !this.app.props.UIOptions.shapeTextOnly,
      allHitElements,
    });
    // The selection can be a whole card. Edit the formula at the pointer,
    // independently of the selection or the grouping of its card.
    const formula = getEditableFormula(allHitElements.at(-1));

    const selectedElements = this.app.scene.getSelectedElements(this.app.state);
    const { selectedElementIds } = this.app.state;
    // The text inside a selected card still belongs to its multi-selection.
    const element =
      this.app.props.UIOptions.shapeTextOnly &&
      selectedElements.length > 1 &&
      isTextElement(hitElement) &&
      !selectedElementIds[hitElement.id] &&
      hitElement.containerId &&
      selectedElementIds[hitElement.containerId]
        ? this.app.scene.getNonDeletedElement(hitElement.containerId) ??
          hitElement
        : hitElement;
    const isHittingCommonBoundBox =
      this.app.selection.isHittingCommonBoundingBoxOfSelectedElements(
        { x, y },
        selectedElements,
      );

    const type = element || isHittingCommonBoundBox ? "element" : "canvas";

    const container = this.dependencies.getContainer()!;
    const { top: offsetTop, left: offsetLeft } =
      container.getBoundingClientRect();
    const left = pointer.clientX - offsetLeft;
    const top = pointer.clientY - offsetTop;

    trackEvent("contextMenu", "openContextMenu", type);

    if (
      element &&
      (!this.app.state.selectedElementIds[element.id] ||
        (this.app.props.UIOptions.shapeTextOnly &&
          isTextElement(element) &&
          selectedElements.length > 1 &&
          isSelectedViaGroup(this.app.state, element)))
    ) {
      // (locked ones too, for the menu to offer unlocking them)
      this.app.selection.select(element, {
        includeLocked: true,
        deep: this.app.props.UIOptions.shapeTextOnly,
        includeBoundText:
          this.app.props.UIOptions.shapeTextOnly && isTextElement(element),
      });
    }
    this.app.setState(
      {
        showHyperlinkPopup: false,
      },
      () => {
        this.app.setState({
          contextMenu: {
            top,
            left,
            items: this.getItems(type, formula?.element.id, element),
          },
        });
      },
    );
  };

  /** starts the long-press which opens the menu on touch devices */
  handlePointerDown = (event: React.PointerEvent<HTMLElement>): void => {
    // deal with opening context menu on touch devices
    if (event.pointerType === "touch") {
      this.isLongPressInvalidated = false;

      if (this.touchTimeout) {
        // If there's already a timer, this means that there's another
        // touch down and we are doing another touch, so we shouldn't open the
        // context menu.
        this.isLongPressInvalidated = true;
      } else {
        // open the context menu with the first touch's clientX and clientY
        // if the touch is not moving
        this.touchTimeout = this.app.ownerWindow.setTimeout(() => {
          this.touchTimeout = 0;
          if (!this.isLongPressInvalidated) {
            this.handleCanvasContextMenu(event);
          }
        }, TOUCH_CTX_MENU_TIMEOUT);
      }
    }
  };

  /** cancels the long-press in progress, if any */
  resetLongPress = () => {
    clearTimeout(this.touchTimeout);
    this.touchTimeout = 0;
    this.isLongPressInvalidated = false;
  };

  /** a moving touch is not a long-press */
  handleTouchMove = (_event: React.TouchEvent<HTMLCanvasElement>) => {
    if (!this.app.isInteractionEnabled()) {
      return;
    }
    this.isLongPressInvalidated = true;
  };

  private getItems = (
    type: "canvas" | "element",
    formulaId?: string,
    element?: NonDeletedExcalidrawElement | null,
  ): ContextMenuItems => {
    const options: ContextMenuItems = [];

    options.push(actionCopyAsPng, actionCopyAsSvg);

    // canvas contextMenu
    // -------------------------------------------------------------------------

    if (type === "canvas") {
      if (this.app.state.viewModeEnabled) {
        return [
          ...options,
          actionToggleGridMode,
          actionToggleViewMode,
          actionToggleMinimap,
          actionToggleStats,
        ];
      }

      return [
        actionPaste,
        CONTEXT_MENU_SEPARATOR,
        actionCopyAsPng,
        actionCopyAsSvg,
        copyText,
        CONTEXT_MENU_SEPARATOR,
        actionSelectAll,
        actionUnlockAllElements,
        CONTEXT_MENU_SEPARATOR,
        actionToggleGridMode,
        actionToggleObjectsSnapMode,
        actionToggleArrowBinding,
        actionToggleMidpointSnapping,
        actionToggleViewMode,
        actionToggleMinimap,
        actionToggleStats,
      ];
    }

    // element contextMenu
    // -------------------------------------------------------------------------

    options.push(copyText);

    if (this.app.state.viewModeEnabled) {
      return [actionCopy, ...options];
    }

    const selected = this.app.scene.getSelectedElements(this.app.state);
    const multipleSelected = selected.length > 1;
    const table = !multipleSelected && isTableElement(element) ? element : null;
    const editTable: Action | false | null = table &&
      !table.locked && {
        name: "editTable",
        label: "table.edit" as const,
        icon: pencilIcon,
        trackEvent: false as const,
        perform: () => {
          this.app.setOpenDialog({ name: "editTable", elementId: table.id });
          return false as const;
        },
      };
    const findReplace =
      (element ? isTextElement(element) : selected.every(isTextElement)) &&
      selected.some(({ id }) => getSearchableText(this.app, id)) &&
      actionFindReplaceText;
    if (
      this.app.props.UIOptions.shapeTextOnly &&
      !multipleSelected &&
      element &&
      isTextElement(element)
    ) {
      const container = getContainerElement(
        element,
        this.app.scene.getNonDeletedElementsMap(),
      );
      if (element.locked || container?.locked) {
        return [copyText, !container?.locked && actionToggleElementLock];
      }
      return [
        {
          name: "editShapeText",
          label: "labels.editShapeText",
          icon: pencilIcon,
          trackEvent: false,
          perform: () => {
            const current = this.app.scene.getNonDeletedElement(element.id);
            if (isTextElement(current)) {
              this.app.text.startTextEditing({
                sceneX: current.x,
                sceneY: current.y,
                textElement: current,
              });
            }
            return false;
          },
        },
        findReplace,
        element.shapeTextBox &&
          !!element.originalText.trim() &&
          isShapeTextContainer(container) && {
            name: "autoFitCardToText",
            label: "labels.autoFitCardToText",
            trackEvent: false,
            perform: async (_elements, _state, _data, app) => {
              const current = app.scene.getNonDeletedElement(element.id);
              if (!isTextElement(current) || !current.shapeTextBox) {
                return false;
              }
              await loadMathTextForElements([current]).catch(console.error);
              const parent = current.containerId
                ? app.scene.getNonDeletedElement(current.containerId)
                : null;
              if (
                app.scene.getNonDeletedElement(current.id) !== current ||
                !isShapeTextContainer(parent) ||
                parent.locked ||
                current.locked
              ) {
                return false;
              }
              const { scene, renderEnvironment } = app;
              const fit = fitShapeToText(parent, current, renderEnvironment);
              if (!fit) {
                return false;
              }
              const mutationOptions = {
                informMutation: false,
                isDragging: false,
              };
              scene.mutateElement(parent, fit.card, mutationOptions);
              scene.mutateElement(current, fit.text, mutationOptions);
              updateBoundElements(parent, scene, { renderEnvironment });
              updateBoundElements(current, scene, { renderEnvironment });
              return {
                elements: scene.getElementsIncludingDeleted(),
                captureUpdate: CaptureUpdateAction.IMMEDIATELY,
              };
            },
          },
        ...getContextProperties(this.app),
        CONTEXT_MENU_SEPARATOR,
        copyText,
        element.shapeTextBox
          ? !!element.originalText.trim() && {
              ...actionDeleteSelected,
              label: "labels.clearShapeText",
            }
          : actionDeleteSelected,
      ];
    }

    const zIndexActions: ContextMenuItems =
      !this.app.props.UIOptions.shapeTextOnly &&
      this.app.editorInterface.formFactor === "desktop"
        ? [
            actionSendBackward,
            actionBringForward,
            actionSendToBack,
            actionBringToFront,
          ]
        : [];

    const shapeTextOnly = this.app.props.UIOptions.shapeTextOnly;
    if (shapeTextOnly) {
      const editCommonProperties =
        multipleSelected &&
        !Object.values(this.app.state.selectedGroupIds).some(Boolean);
      return [
        editTable,
        formulaId ? editFormulaAction(formulaId) : null,
        findReplace,
        ...getContextProperties(this.app, editCommonProperties),
        actionToggleCropEditor,
        actionConvertToPieSlice,
        actionToggleLinearEditor,
        actionToggleElementLock,
        {
          name: "arrange",
          label: "labels.arrange",
          icon: arrangeIcon,
          items: [
            actionGroup,
            actionUngroup,
            actionWrapSelectionInFrame,
            actionSelectAllElementsInFrame,
            actionRemoveAllElementsFromFrame,
            actionAlignLeft,
            actionAlignHorizontallyCentered,
            actionAlignRight,
            actionAlignTop,
            actionAlignVerticallyCentered,
            actionAlignBottom,
            distributeHorizontally,
            distributeVertically,
            actionFlipHorizontal,
            actionFlipVertical,
          ],
        },
        {
          name: "copyAndExport",
          label: "labels.copyAndExport",
          items: [
            actionCopy,
            actionCut,
            actionPaste,
            actionCopyStyles,
            actionPasteStyles,
            actionCopyAsPng,
            actionCopyAsSvg,
            actionAddToLibrary,
            actionCopyElementLink,
          ],
        },
        actionLink,
        actionDuplicateSelection,
        CONTEXT_MENU_SEPARATOR,
        actionDeleteSelected,
      ];
    }

    return [
      formulaId ? editFormulaAction(formulaId) : null,
      findReplace,
      CONTEXT_MENU_SEPARATOR,
      actionCut,
      actionCopy,
      actionPaste,
      CONTEXT_MENU_SEPARATOR,
      actionSelectAllElementsInFrame,
      actionRemoveAllElementsFromFrame,
      actionWrapSelectionInFrame,
      CONTEXT_MENU_SEPARATOR,
      actionToggleCropEditor,
      actionConvertToPieSlice,
      CONTEXT_MENU_SEPARATOR,
      ...options,
      CONTEXT_MENU_SEPARATOR,
      actionCopyStyles,
      actionPasteStyles,
      CONTEXT_MENU_SEPARATOR,
      actionGroup,
      actionTextAutoResize,
      actionUnbindText,
      actionBindText,
      actionWrapTextInContainer,
      actionUngroup,
      CONTEXT_MENU_SEPARATOR,
      actionAddToLibrary,
      CONTEXT_MENU_SEPARATOR,
      {
        name: "arrange",
        label: "labels.arrange",
        icon: arrangeIcon,
        items: [
          ...zIndexActions,
          CONTEXT_MENU_SEPARATOR,
          actionAlignLeft,
          actionAlignHorizontallyCentered,
          actionAlignRight,
          CONTEXT_MENU_SEPARATOR,
          actionAlignTop,
          actionAlignVerticallyCentered,
          actionAlignBottom,
          CONTEXT_MENU_SEPARATOR,
          distributeHorizontally,
          distributeVertically,
          CONTEXT_MENU_SEPARATOR,
          actionFlipHorizontal,
          actionFlipVertical,
        ],
      },
      CONTEXT_MENU_SEPARATOR,
      actionToggleLinearEditor,
      CONTEXT_MENU_SEPARATOR,
      actionLink,
      actionCopyElementLink,
      CONTEXT_MENU_SEPARATOR,
      actionDuplicateSelection,
      actionToggleElementLock,
      CONTEXT_MENU_SEPARATOR,
      actionDeleteSelected,
    ];
  };

  render = () => {
    const { contextMenu } = this.app.state;

    if (!this.app.isDefaultUIEnabled() || !contextMenu) {
      return null;
    }

    return (
      <ContextMenu
        items={contextMenu.items}
        top={contextMenu.top}
        left={contextMenu.left}
        actionManager={this.app.actionManager}
        onClose={(callback) => {
          this.app.setState({ contextMenu: null }, () => {
            this.app.focusContainer();
            callback?.();
          });
        }}
      />
    );
  };
}
