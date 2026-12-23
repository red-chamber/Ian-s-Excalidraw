import { FONT_FAMILY, VERTICAL_ALIGN, getFontString } from "@excalidraw/common";
import { newTextElement } from "./newElement";
import { wrapText } from "./textWrapping";
import type { RenderEnvironment } from "./renderEnvironment";
import type {
  ExcalidrawIframeElement,
  NonDeletedExcalidrawElement,
} from "./types";

export const createSrcDoc = (body: string) => {
  return `<html><body>${body}</body></html>`;
};

export const createGeneratedIframePlaceholder = (
  element: ExcalidrawIframeElement,
  renderEnvironment?: RenderEnvironment,
): NonDeletedExcalidrawElement => {
  const text = "IFrame element";
  const fontSize = Math.max(
    Math.min(element.width / 2, element.width / text.length),
    element.width / 30,
  );
  const fontFamily = FONT_FAMILY.Helvetica;

  const fontString = getFontString({
    fontSize,
    fontFamily,
  });

  return newTextElement({
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
    strokeColor:
      element.strokeColor !== "transparent" ? element.strokeColor : "black",
    backgroundColor: "transparent",
    fontFamily,
    fontSize,
    text: wrapText(text, fontString, element.width - 20, renderEnvironment),
    textAlign: "center",
    verticalAlign: VERTICAL_ALIGN.MIDDLE,
    angle: element.angle ?? 0,
    renderEnvironment,
  });
};
