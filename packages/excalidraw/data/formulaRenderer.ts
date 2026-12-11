import { MIME_TYPES } from "@excalidraw/common";
import { renderMathVector } from "@excalidraw/element";

import { getDataURL_sync } from "./blob";

export const renderFormula = async (latex: string, display: boolean) => {
  const { viewBox, svg } = await renderMathVector(latex, display);
  return {
    width: viewBox[2],
    height: viewBox[3],
    dataURL: getDataURL_sync(
      svg.replaceAll("currentColor", "#203047"),
      MIME_TYPES.svg,
    ),
  };
};
