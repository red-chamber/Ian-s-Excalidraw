import { ROUNDNESS } from "@excalidraw/common";

import {
  Scene,
  addNewNodes,
  newElement,
  isFlowchartNodeElement,
} from "@excalidraw/element";

import type { AppState } from "../../types";

describe("flowchart", () => {
  it("creates connected rectangles", () => {
    const rectangle = {
      ...newElement({
        type: "rectangle",
        x: 100,
        y: 100,
        width: 240,
        height: 260,
        roundness: { type: ROUNDNESS.PROPORTIONAL_RADIUS },
        roughness: 2,
        backgroundColor: "#ffec99",
        strokeColor: "#1e1e1e",
        strokeWidth: 2,
      }),
      type: "rectangle" as const,
    };
    const scene = new Scene([rectangle], { skipValidation: true });
    const {
      nodes: [nextNode, bindingArrow],
    } = addNewNodes(
      rectangle,
      {
        currentItemEndArrowhead: "arrow",
      } as AppState,
      "right",
      scene,
      1,
    );

    expect(isFlowchartNodeElement(rectangle)).toBe(true);
    expect(isFlowchartNodeElement(nextNode)).toBe(true);
    expect(nextNode).toMatchObject({
      type: "rectangle",
      x: rectangle.x + rectangle.width + 100,
      y: rectangle.y,
      width: rectangle.width,
      height: rectangle.height,
      roundness: rectangle.roundness,
      roughness: rectangle.roughness,
      backgroundColor: rectangle.backgroundColor,
      strokeColor: rectangle.strokeColor,
      strokeWidth: rectangle.strokeWidth,
    });
    expect(bindingArrow).toMatchObject({
      type: "arrow",
      startBinding: { elementId: rectangle.id },
      endBinding: { elementId: nextNode.id },
    });
  });
});
