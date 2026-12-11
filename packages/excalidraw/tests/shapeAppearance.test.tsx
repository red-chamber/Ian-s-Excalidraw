import {
  computeBucketFillPolygon,
  mergeLegacyShapeFills,
} from "@excalidraw/element";
import {
  pointFrom,
  type GlobalPoint,
  type LocalPoint,
  type Radians,
} from "@excalidraw/math";

import { Excalidraw } from "../index";
import { getResizeEdgeGuides } from "../resizeEdgeGuides";
import { exportScene } from "../scene/export";

import type { NormalizedZoomValue } from "../types";

import { API } from "./helpers/api";
import { Pointer } from "./helpers/ui";
import {
  act,
  fireEvent,
  GlobalTestState,
  render,
  screen,
  waitFor,
} from "./test-utils";

it.each([false, true])(
  "fits the selection border and resize handles to the shape at 50% zoom (grouped: %s)",
  async (grouped) => {
    await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
    const { app } = window.h;
    const groupIds = grouped ? ["card"] : [];
    const rectangle = API.createElement({
      type: "rectangle",
      x: 60,
      y: 80,
      width: 100,
      height: 90,
      groupIds,
      backgroundColor: "#ffffff",
    });
    const label = API.createElement({
      type: "text",
      x: 90,
      y: 105,
      width: 40,
      height: 20,
      text: "Card",
      groupIds,
    });
    const elements = grouped ? [rectangle, label] : [rectangle];
    API.setElements(elements);
    API.setAppState({
      scrollX: 0,
      scrollY: 0,
      zoom: { value: 0.5 as NormalizedZoomValue },
    });
    const context = GlobalTestState.interactiveCanvas.getContext("2d")!;
    const strokeRect = vi.spyOn(context, "strokeRect");
    strokeRect.mockClear();
    new Pointer("mouse").clickAt(35, 50);

    expect(API.getSelectedElements()).toHaveLength(elements.length);
    await waitFor(() =>
      expect(strokeRect).toHaveBeenCalledWith(-50, -45, 100, 90),
    );
    expect(
      app.selectionTool.getTransformHandleAt(elements, 158, 168, "mouse"),
    ).toMatchObject({ transformHandleType: "se" });
  },
);

it("paints the original shape and edits stroke and background opacity independently", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const rectangle = API.createElement({
    type: "rectangle",
    x: 40,
    y: 60,
    width: 170,
    height: 110,
    opacity: 80,
    strokeColor: "#222222",
    backgroundColor: "transparent",
    roundness: null,
  });
  API.setElements([rectangle]);
  API.setAppState({
    currentItemBackgroundColor: "#e03131",
    currentItemFillStyle: "solid",
    currentItemOpacity: 50,
  });
  const mouse = new Pointer("mouse");
  act(() => app.setActiveTool({ type: "bucketfill" }));
  mouse.clickAt(100, 100);

  expect(app.scene.getNonDeletedElements()).toHaveLength(1);
  expect(app.scene.getNonDeletedElement(rectangle.id)).toMatchObject({
    opacity: 80,
    backgroundColor: "#e03131",
    backgroundOpacity: 50,
  });
  act(() => app.setActiveTool({ type: "selection" }));
  mouse.rightClickAt(100, 100);
  fireEvent.keyDown(await screen.findByTestId("objectStyle"), {
    key: "ArrowRight",
  });
  const stroke = await screen.findByRole("spinbutton", {
    name: "Stroke opacity",
  });
  expect(stroke).toHaveValue(80);
  expect(
    screen.getByRole("spinbutton", { name: "Background opacity" }),
  ).toHaveValue(50);
  fireEvent.change(stroke, { target: { value: "0" } });
  fireEvent.blur(stroke);
  const updated = app.scene.getNonDeletedElement(rectangle.id)!;
  expect(updated).toMatchObject({ opacity: 0, backgroundOpacity: 50 });
  const svg = await exportScene({
    type: "svg",
    data: { elements: [updated], files: {} },
  });
  expect(
    svg.querySelector('path[stroke="#222222"][opacity="0"]'),
  ).not.toBeNull();
  expect(
    svg.querySelector('path[fill="#e03131"][opacity="0.5"]'),
  ).not.toBeNull();
});

it("folds old paint only when it covers the whole matching shape", () => {
  const rectangle = API.createElement({
    type: "rectangle",
    x: 40,
    y: 60,
    width: 170,
    height: 110,
    backgroundColor: "transparent",
    opacity: 80,
    roundness: null,
  });
  const region = computeBucketFillPolygon({
    point: pointFrom<GlobalPoint>(100, 100),
    elements: [rectangle],
    elementsMap: new Map([[rectangle.id, rectangle]]),
  });
  if (!region.ok) {
    throw new Error(region.reason);
  }
  const [first] = region.scenePoints;
  const points = region.scenePoints.map(([x, y]) =>
    pointFrom<LocalPoint>(x - first[0], y - first[1]),
  );
  const paint = API.createElement({
    type: "line",
    x: first[0],
    y: first[1],
    points,
    polygon: true,
    strokeColor: "transparent",
    backgroundColor: "#e03131",
    fillStyle: "solid",
    opacity: 50,
    roundness: null,
  });
  const migrated = mergeLegacyShapeFills([paint, rectangle]);
  expect(migrated[0].isDeleted).toBe(true);
  expect(migrated[1]).toMatchObject({
    backgroundOpacity: 50,
    opacity: 80,
    backgroundColor: "#e03131",
  });
  const partial = {
    ...paint,
    points: paint.points.map(([x, y]) => pointFrom<LocalPoint>(x * 0.5, y)),
  };
  expect(mergeLegacyShapeFills([partial, rectangle])[0].isDeleted).toBe(false);
  const [a, b, ...rest] = paint.points;
  const smallNotch = {
    ...paint,
    points: [
      a,
      pointFrom<LocalPoint>((a[0] + b[0]) / 2 + 1, (a[1] + b[1]) / 2 + 1),
      b,
      ...rest,
    ],
  };
  expect(mergeLegacyShapeFills([smallNotch, rectangle])[0].isDeleted).toBe(
    false,
  );
});

it("extends the nearby parallel edge during resizing and clears the guide on release", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const first = API.createElement({
    type: "rectangle",
    x: 60,
    y: 80,
    width: 100,
    height: 90,
  });
  const reference = API.createElement({
    type: "rectangle",
    x: 200,
    y: 210,
    width: 100,
    height: 80,
  });
  API.setElements([first, reference]);
  API.setAppState({ objectsSnapModeEnabled: true, width: 800, height: 600 });
  API.setSelectedElements([first]);
  const mouse = new Pointer("mouse");
  mouse.downAt(160, 125);
  mouse.moveTo(199, 125);
  expect(window.h.state.snapLines).toContainEqual({
    type: "edge",
    points: [
      [200, 70],
      [200, 300],
    ],
  });
  expect(window.h.app.scene.getNonDeletedElement(first.id)?.width).toBeCloseTo(
    140,
  );
  mouse.upAt();
  expect(window.h.state.snapLines).toHaveLength(0);
});

it("projects a rotated parallel guide back onto the canvas", () => {
  const angle = (Math.PI / 4) as Radians;
  const shape = API.createElement({
    type: "rectangle",
    x: -50,
    y: -40,
    width: 100,
    height: 80,
    angle,
  });
  const guides = getResizeEdgeGuides(
    { angle, bounds: [[50, 60, 120, 120]] },
    [shape],
    new Map(),
    "e",
    1,
  );
  expect(guides).toHaveLength(1);
  const [a, b] = guides[0].points;
  expect(a[0] + a[1]).toBeCloseTo(50 * Math.SQRT2);
  expect(b[0] + b[1]).toBeCloseTo(50 * Math.SQRT2);
});
