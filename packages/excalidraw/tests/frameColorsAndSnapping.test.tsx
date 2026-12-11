import {
  isArrowElement,
  isLineElement,
  isNonDeletedElement,
} from "@excalidraw/element";
import { ARROW_TYPE } from "@excalidraw/common";
import { pointFrom, type LocalPoint } from "@excalidraw/math";

import { actionToggleObjectsSnapMode } from "../actions/actionToggleObjectsSnapMode";
import { actionChangeStrokeColor } from "../actions/actionProperties";
import {
  DEFAULT_COLOR_LIBRARY,
  LIBRARY_BLACK,
  restoreColorLibrary,
} from "../colorLibrary";
import { restoreElements } from "../data/restore";
import { Excalidraw } from "../index";
import { exportScene } from "../scene/export";

import { API } from "./helpers/api";
import { Pointer } from "./helpers/ui";
import { act, fireEvent, render, screen, waitFor, within } from "./test-utils";

it("restores the converter's locked tint as a frame fill and paints it below children", async () => {
  const frame = API.createElement({
    type: "frame",
    id: "legacy",
    x: 40,
    y: 50,
    width: 180,
    height: 130,
  });
  const tint = {
    ...API.createElement({
      type: "rectangle",
      id: "legacy_tint",
      frameId: frame.id,
      x: 41,
      y: 51,
      width: 178,
      height: 128,
      backgroundColor: "#ddbbaa",
      fillStyle: "solid",
    }),
    locked: true,
  };
  const child = API.createElement({
    type: "rectangle",
    frameId: frame.id,
    x: 76,
    y: 87,
    width: 40,
    height: 30,
    strokeColor: "#ff0000",
  });
  const elements = restoreElements([child, frame, tint], null).filter(
    isNonDeletedElement,
  );
  const updatedFrame = elements.find((element) => element.type === "frame")!;
  expect(elements.map((element) => element.id)).toEqual([child.id, frame.id]);
  expect(updatedFrame.backgroundColor).toBe(tint.backgroundColor);
  const svg = await exportScene({
    type: "svg",
    data: { elements },
    config: { exportingFrame: updatedFrame, canvasBackgroundColor: false },
  });
  const fill = svg.querySelector('rect[fill="#ddbbaa"]')!;
  const childStroke = svg.querySelector('path[stroke="#ff0000"]')!;
  expect(
    fill.compareDocumentPosition(childStroke) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(fill.getAttribute("stroke")).toBeNull();
});

it("adds available swatches in the library, restricts frame fills, and hides deleted swatches in exports", async () => {
  const { container } = await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }} />,
  );
  const { app } = window.h;
  expect(app.state.colorLibrary).toEqual(DEFAULT_COLOR_LIBRARY);
  const frame = API.createElement({
    type: "frame",
    x: 50,
    y: 60,
    width: 170,
    height: 120,
  });
  API.setElements([frame]);

  fireEvent.click(container.querySelector(".default-sidebar-trigger")!);
  const panel = await screen.findByRole("region", { name: "Colors" });
  fireEvent.change(within(panel).getByRole("textbox", { name: "Hex color" }), {
    target: { value: "#5496b9" },
  });
  fireEvent.click(within(panel).getByRole("button", { name: "Add" }));
  expect(app.state.colorLibrary?.colors).toContain("#5496b9");

  const mouse = new Pointer("mouse");
  mouse.rightClickAt(50, 120);
  fireEvent.keyDown(await screen.findByTestId("objectStyle"), {
    key: "ArrowRight",
  });
  const picker = await screen.findByRole("group", { name: "Background" });
  expect(within(picker).getAllByRole("button")).toHaveLength(9);
  expect(
    within(picker).getByRole("button", { name: "Transparent fill" }),
  ).toHaveAttribute("aria-pressed", "true");
  const swatch = within(picker).getByRole("button", { name: "#5496B9" });
  expect(swatch).toHaveStyle({ backgroundColor: "#5496b9" });
  fireEvent.click(swatch);
  await waitFor(() =>
    expect(app.scene.getNonDeletedElement(frame.id)?.backgroundColor).toBe(
      "#5496b9",
    ),
  );

  const colorPanel = await screen.findByRole("region", { name: "Colors" });
  fireEvent.click(within(colorPanel).getByRole("button", { name: "#5496B9" }));
  fireEvent.click(
    within(colorPanel).getByRole("button", { name: "Delete selected color" }),
  );
  expect(app.state.colorLibrary?.removed).toContain("#5496b9");
  const exportCurrentFrame = () =>
    exportScene({
      type: "svg",
      data: { elements: app.scene.getNonDeletedElements() },
      config: { colorLibrary: app.state.colorLibrary, frames: { name: false } },
    });
  expect(
    (await exportCurrentFrame()).querySelector('rect[fill="#5496b9"]'),
  ).toBeNull();
  expect(app.scene.getNonDeletedElement(frame.id)?.backgroundColor).toBe(
    "#5496b9",
  );

  fireEvent.click(within(colorPanel).getByRole("button", { name: "Add" }));
  expect(
    (await exportCurrentFrame()).querySelector('rect[fill="#5496b9"]'),
  ).not.toBeNull();
});

it("restores protected black and white swatches and keeps body text black", async () => {
  const text = API.createElement({
    type: "text",
    text: "Body",
    x: 50,
    y: 60,
    strokeColor: "#e03131",
  });
  const { container } = await render(
    <Excalidraw
      initialData={{
        elements: [text],
        appState: {
          colorLibrary: {
            colors: ["#e03131"],
            removed: [LIBRARY_BLACK, "#ffffff"],
          },
        },
      }}
      UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }}
    />,
  );
  const { app } = window.h;
  expect(app.state.colorLibrary).toEqual({
    colors: ["#e03131", LIBRARY_BLACK, "#ffffff"],
    removed: [],
    recentlyRemoved: [],
  });
  const currentText = app.scene.getNonDeletedElement(text.id)!;
  expect(currentText.strokeColor).toBe(LIBRARY_BLACK);
  API.setSelectedElements([currentText]);
  act(() =>
    app.actionManager.executeAction(actionChangeStrokeColor, "contextMenu", {
      color: "#e03131",
    }),
  );
  API.updateElement(currentText, { strokeColor: "#ffffff" });
  expect(app.scene.getNonDeletedElement(text.id)?.strokeColor).toBe(
    LIBRARY_BLACK,
  );

  fireEvent.click(container.querySelector(".default-sidebar-trigger")!);
  const panel = await screen.findByRole("region", { name: "Colors" });
  const deleteButton = within(panel).getByRole("button", {
    name: "Delete selected color",
  });
  for (const color of [LIBRARY_BLACK, "#ffffff"]) {
    fireEvent.click(
      within(panel).getByRole("button", { name: color.toUpperCase() }),
    );
    expect(deleteButton).toBeDisabled();
  }
});

it("undoes the two newest swatch deletions without reviving older swatches", async () => {
  const { container } = await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }} />,
  );
  const { app } = window.h;
  const [, , first, second, third] = DEFAULT_COLOR_LIBRARY.colors;

  fireEvent.click(container.querySelector(".default-sidebar-trigger")!);
  const panel = within(await screen.findByRole("region", { name: "Colors" }));
  const undo = panel.getByRole("button", { name: "Undo deletion" });
  expect(undo).toBeDisabled();
  for (const color of [first, second, third]) {
    fireEvent.click(panel.getByRole("button", { name: color.toUpperCase() }));
    fireEvent.click(panel.getByRole("button", { name: "Delete selected color" }));
  }

  expect(app.state.colorLibrary?.recentlyRemoved).toEqual([second, third]);
  expect(
    restoreColorLibrary({
      colors: app.state.colorLibrary!.colors,
      removed: [first, second, third],
    })?.recentlyRemoved,
  ).toEqual([second, third]);
  fireEvent.click(undo);
  expect(app.state.colorLibrary?.colors).toContain(third);
  fireEvent.click(undo);
  expect(app.state.colorLibrary?.colors).toContain(second);
  expect(app.state.colorLibrary?.removed).toEqual([first]);
  expect(restoreColorLibrary(app.state.colorLibrary)?.recentlyRemoved).toEqual([]);
  expect(undo).toBeDisabled();
});

it("puts a newly drawn line tip on a box edge away from its corners and midpoint", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  API.setElements([
    API.createElement({
      type: "rectangle",
      x: 205,
      y: 90,
      width: 110,
      height: 90,
    }),
  ]);
  API.setAppState({ objectsSnapModeEnabled: true, gridModeEnabled: true });
  act(() => app.setActiveTool({ type: "line" }));
  const mouse = new Pointer("mouse");
  mouse.downAt(70, 106);
  mouse.moveTo(201, 122);
  mouse.upAt();
  const line = app.scene.getNonDeletedElements().find(isLineElement)!;
  const [x, y] = line.points.at(-1)!;
  expect(line.x + x).toBeCloseTo(205, 6);
  expect(line.y + y).toBeCloseTo(122, 6);
});

it("hides the decorations tied to a removed note fill and arrow stroke", async () => {
  const note = API.createElement({
    type: "stickynote",
    backgroundColor: "#5496b9",
    x: 40,
    y: 60,
  });
  const arrow = API.createElement({
    type: "arrow",
    strokeColor: "#5496b9",
    endArrowhead: "circle_outline",
    x: 200,
    y: 60,
    points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(100, 30)],
  });
  const svg = await exportScene({
    type: "svg",
    data: { elements: [note, arrow] },
    config: {
      colorLibrary: DEFAULT_COLOR_LIBRARY,
      canvasBackgroundColor: false,
    },
  });
  expect(svg.querySelector('clipPath[id^="sticky-note-clipPath-"]')).toBeNull();
  expect(
    svg.querySelector('path[fill="#5496b9"], path[stroke="#5496b9"]'),
  ).toBeNull();
  expect(svg.querySelector("ellipse, circle")).toBeNull();
});

it("pulls previously spaced elbow connectors onto the outline without breaking binding", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const target = API.createElement({
    type: "rectangle",
    x: 205,
    y: 90,
    width: 110,
    height: 90,
  });
  const arrow = API.createElement({
    type: "arrow",
    elbowed: true,
    x: 70,
    y: 112,
    points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(129, 0)],
    endBinding: {
      elementId: target.id,
      mode: "orbit",
      fixedPoint: [-6 / 110, 22 / 90],
    },
  });
  API.setElements([target, arrow]);
  act(() => app.actionManager.executeAction(actionToggleObjectsSnapMode, "ui"));
  const result = app.scene.getNonDeletedElements().find(isArrowElement)!;
  const [x, y] = result.points.at(-1)!;
  expect(result.x + x).toBeCloseTo(205, 6);
  expect(result.y + y).toBeCloseTo(112, 6);
  expect(result.endBinding).toMatchObject({
    elementId: target.id,
    snapToEdge: true,
  });
});

it("commits a new elbow arrow at the same edge it previews", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const target = API.createElement({
    type: "rectangle",
    x: 205,
    y: 90,
    width: 110,
    height: 90,
  });
  API.setElements([target]);
  API.setAppState({
    currentItemArrowType: ARROW_TYPE.elbow,
    objectsSnapModeEnabled: true,
  });
  act(() => app.setActiveTool({ type: "arrow" }));
  const mouse = new Pointer("mouse");
  mouse.downAt(70, 112);
  mouse.moveTo(201, 122);
  const preview = app.scene.getNonDeletedElements().find(isArrowElement)!;
  expect(preview.x + preview.points.at(-1)![0]).toBeCloseTo(205, 6);
  mouse.upAt();
  const arrow = app.scene.getNonDeletedElements().find(isArrowElement)!;
  expect(arrow.x + arrow.points.at(-1)![0]).toBeCloseTo(205, 6);
  expect(arrow.endBinding).toMatchObject({
    elementId: target.id,
    snapToEdge: true,
  });
});
