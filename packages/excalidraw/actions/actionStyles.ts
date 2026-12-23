import {
  DEFAULT_FONT_SIZE,
  DEFAULT_FONT_FAMILY,
  DEFAULT_TEXT_ALIGN,
  CODES,
  KEYS,
  getLineHeight,
} from "@excalidraw/common";

import { newElementWith } from "@excalidraw/element";

import {
  hasBoundTextElement,
  canApplyRoundnessTypeToElement,
  getDefaultRoundnessTypeForElement,
  isFrameLikeElement,
  isArrowElement,
  isElbowArrow,
  isExcalidrawElement,
  isShapeTextContainer,
  isTextElement,
  updateElbowArrowRoute,
} from "@excalidraw/element";

import {
  getBoundTextElement,
  redrawTextBoundingBox,
} from "@excalidraw/element";

import { CaptureUpdateAction } from "@excalidraw/history";

import { supportsIndependentBackground } from "@excalidraw/element";

import type { ExcalidrawTextElement } from "@excalidraw/element/types";

import { paintIcon } from "../components/icons";

import { t } from "../i18n";
import { getSelectedElements } from "../scene";

import { register } from "./register";

// `copiedStyles` is exported only for tests.
export let copiedStyles: string = "{}";

export const actionCopyStyles = register({
  name: "copyStyles",
  label: "labels.copyStyles",
  icon: paintIcon,
  trackEvent: { category: "element" },
  perform: (elements, appState, formData, app) => {
    const elementsCopied = [];
    const element = elements.find((el) => appState.selectedElementIds[el.id]);
    elementsCopied.push(element);
    if (element && hasBoundTextElement(element)) {
      const boundTextElement = getBoundTextElement(
        element,
        app.scene.getNonDeletedElementsMap(),
      );
      elementsCopied.push(boundTextElement);
    }
    if (element) {
      copiedStyles = JSON.stringify(elementsCopied);
    }
    return {
      appState: {
        ...appState,
        toast: { message: t("toast.copyStyles") },
      },
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    };
  },
  keyTest: (event) =>
    event[KEYS.CTRL_OR_CMD] && event.altKey && event.code === CODES.C,
});

export const actionPasteStyles = register({
  name: "pasteStyles",
  label: "labels.pasteStyles",
  icon: paintIcon,
  trackEvent: { category: "element" },
  perform: (elements, appState, formData, app) => {
    const elementsCopied = JSON.parse(copiedStyles);
    const pastedElement = elementsCopied[0];
    const boundTextElement = elementsCopied[1];
    if (!isExcalidrawElement(pastedElement)) {
      return { elements, captureUpdate: CaptureUpdateAction.EVENTUALLY };
    }

    const selectedElements = getSelectedElements(elements, appState, {
      includeBoundTextElement: true,
    });
    const selectedElementIds = selectedElements.map((element) => element.id);
    const nextElements = elements.map((element) => {
      if (selectedElementIds.includes(element.id)) {
        let elementStylesToCopyFrom = pastedElement;
        if (isTextElement(element) && element.containerId) {
          elementStylesToCopyFrom = boundTextElement;
        }
        if (!elementStylesToCopyFrom) {
          return element;
        }
        let newElement = newElementWith(element, {
          backgroundColor: elementStylesToCopyFrom?.backgroundColor,
          strokeWidth: elementStylesToCopyFrom?.strokeWidth,
          strokeColor: elementStylesToCopyFrom?.strokeColor,
          strokeStyle: elementStylesToCopyFrom?.strokeStyle,
          fillStyle: elementStylesToCopyFrom?.fillStyle,
          opacity: elementStylesToCopyFrom?.opacity,
          ...(supportsIndependentBackground(element) &&
          (element.backgroundOpacity != null ||
            elementStylesToCopyFrom.backgroundOpacity != null)
            ? {
                backgroundOpacity:
                  elementStylesToCopyFrom.backgroundOpacity ??
                  elementStylesToCopyFrom.opacity,
              }
            : {}),
          roughness: elementStylesToCopyFrom?.roughness,
          roundness: elementStylesToCopyFrom.roundness
            ? canApplyRoundnessTypeToElement(
                elementStylesToCopyFrom.roundness.type,
                element,
              )
              ? elementStylesToCopyFrom.roundness
              : getDefaultRoundnessTypeForElement(element)
            : null,
        });

        if (isTextElement(newElement)) {
          const sourceText = elementStylesToCopyFrom as ExcalidrawTextElement;
          const fontSize = sourceText.fontSize || DEFAULT_FONT_SIZE;
          const fontFamily = sourceText.fontFamily || DEFAULT_FONT_FAMILY;
          let container = null;
          const containerId = newElement.containerId;
          if (containerId) {
            container =
              selectedElements.find((element) => element.id === containerId) ||
              null;
          }
          const newTextElement = newElementWith(newElement, {
            fontSize,
            fontFamily,
            textAlign: sourceText.textAlign || DEFAULT_TEXT_ALIGN,
            lineHeight: sourceText.lineHeight || getLineHeight(fontFamily),
          });
          newElement = newTextElement;

          redrawTextBoundingBox(
            newTextElement,
            container,
            app.scene,
            app.renderEnvironment,
          );
        }

        if (
          newElement.type === "arrow" &&
          isArrowElement(elementStylesToCopyFrom)
        ) {
          newElement = newElementWith(newElement, {
            startArrowhead: elementStylesToCopyFrom.startArrowhead,
            endArrowhead: elementStylesToCopyFrom.endArrowhead,
          });
          if (isElbowArrow(newElement)) {
            newElement = newElementWith(
              newElement,
              updateElbowArrowRoute(
                newElement,
                app.scene.getNonDeletedElementsMap(),
              ),
            );
          }
        }

        if (isFrameLikeElement(element)) {
          newElement = newElementWith(newElement, {
            roundness: null,
            backgroundColor: "transparent",
          });
        }

        return newElement;
      }
      return element;
    });

    return {
      elements: nextElements,
      ...(app.props.UIOptions.shapeTextOnly &&
        selectedElements.some(isShapeTextContainer) && {
          appState: {
            ...appState,
            currentItemCardStrokeColor: pastedElement.strokeColor,
          },
        }),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    };
  },
  keyTest: (event) =>
    event[KEYS.CTRL_OR_CMD] && event.altKey && event.code === CODES.V,
});
