import {
  isArrowElement,
  isLineElement,
  isNonDeletedElement,
} from "@excalidraw/element";
import {
  ARROW_TYPE,
  ROUNDNESS,
  THEME,
  applyDarkModeFilter,
  getFontFamilyString,
  localFontFamily,
} from "@excalidraw/common";
import { pointFrom, type LocalPoint } from "@excalidraw/math";

import { actionToggleLinearEditor } from "../actions/actionLinearEditor";
import { actionToggleObjectsSnapMode } from "../actions/actionToggleObjectsSnapMode";
import {
  actionChangeOpacity,
  actionChangeStrokeColor,
  actionChangeStrokeStyle,
  actionChangeStrokeWidth,
} from "../actions/actionProperties";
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
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  withExcalidrawDimensions,
  within,
} from "./test-utils";

it.each(["diamond", "rectangle", "ellipse"] as const)(
  "shows the stroke on a %s when picking a visible color after hiding its stroke",
  async (type) => {
    await render(
      <Excalidraw
        UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }}
        initialData={{ appState: { currentItemOpacity: 0 } }}
      />,
    );
    const { app } = window.h;
    expect(app.state.currentItemOpacity).toBe(100);
    const shape = {
      ...API.createElement({
        type,
        x: 50,
        y: 60,
        width: 180,
        height: 120,
        strokeColor: LIBRARY_BLACK,
        backgroundColor: "#ffffff",
        fillStyle: "solid",
      }),
      backgroundOpacity: 55,
    };
    API.setElements([shape]);
    API.setSelectedElements([shape]);
    act(() =>
      app.actionManager.executeAction(actionChangeOpacity, "contextMenu", 0),
    );
    expect(app.state.currentItemOpacity).toBe(100);
    expect(app.scene.getNonDeletedElement(shape.id)?.opacity).toBe(0);

    const mouse = new Pointer("mouse");
    mouse.rightClickAt(50, 120);
    fireEvent.keyDown(await screen.findByTestId("objectStyle"), {
      key: "ArrowRight",
    });
    const stroke = await screen.findByRole("group", { name: "Stroke" });
    fireEvent.click(within(stroke).getByRole("button", { name: "#1971C2" }));

    act(() => {
      app.actionManager.executeAction(
        actionChangeStrokeWidth,
        "contextMenu",
        "bold",
      );
      app.actionManager.executeAction(
        actionChangeStrokeStyle,
        "contextMenu",
        "dashed",
      );
    });
    const recolored = app.scene.getNonDeletedElement(shape.id)!;
    expect(recolored).toMatchObject({
      strokeColor: "#1971c2",
      opacity: 100,
      backgroundOpacity: 55,
      strokeStyle: "dashed",
    });
    expect(recolored.strokeWidth).toBeGreaterThan(shape.strokeWidth);
    const svg = await exportScene({
      type: "svg",
      data: { elements: [recolored] },
      config: { colorLibrary: app.state.colorLibrary },
    });
    const outline = svg.querySelector('path[stroke="#1971c2"]');
    expect(outline).not.toBeNull();
    expect(outline).not.toHaveAttribute("stroke-opacity", "0");
    expect(outline).toHaveAttribute("stroke-dasharray");
  },
);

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

it("links imported and new frame titles to their outlines and the body font in the editor and SVG", async () => {
  const [, , red, , , , blue] = DEFAULT_COLOR_LIBRARY.colors;
  const old = {
    ...API.createElement({
      type: "frame",
      x: 50,
      y: 80,
      width: 170,
      height: 120,
      strokeColor: red,
    }),
    name: "# Old frame",
    customData: {
      frameTitleStyle: {
        fontSize: 30,
        color: "#ffffff",
        backgroundColor: "#c0ffee",
      },
    },
  };
  const fresh = {
    ...API.createElement({
      type: "frame",
      x: 250,
      y: 80,
      width: 170,
      height: 120,
      strokeColor: LIBRARY_BLACK,
    }),
    name: "New frame",
  };
  const fontFamily = localFontFamily("Arial");
  const { container } = await render(
    <Excalidraw
      initialData={{ elements: [old, fresh] }}
      UIOptions={{
        shapeTextOnly: true,
        libraryColorsOnly: true,
        textFontFamily: fontFamily,
      }}
    />,
  );
  const { app } = window.h;
  await withExcalidrawDimensions({ width: 1000, height: 650 }, async () => {
    // jsdom does not size the backing canvas alongside the editor bounds.
    app.canvas.width = 1000;
    app.canvas.height = 650;
    API.setAppState({ width: 1000, height: 650, scrollX: 0, scrollY: 0 });
    expect(
      app.scene.getNonDeletedFramesLikes().map((frame) => frame.name),
    ).toEqual([old.name, fresh.name]);
    const oldTitle = await within(container).findByText(old.name);
    const freshTitle = within(container).getByText(fresh.name);
    expect(oldTitle).toHaveStyle({
      color: LIBRARY_BLACK,
      backgroundColor: red,
      fontSize: "22.5px",
    });
    expect(freshTitle).toHaveStyle({
      color: LIBRARY_BLACK,
      backgroundColor: LIBRARY_BLACK,
      fontSize: "22.5px",
    });
    expect(oldTitle.style.fontFamily).toContain("Arial");
    expect(freshTitle.style.fontFamily).toContain("Arial");
    expect(app.state.colorLibrary?.colors).not.toContain("#c0ffee");

    API.setSelectedElements([old]);
    act(() =>
      app.actionManager.executeAction(actionChangeStrokeColor, "contextMenu", {
        color: blue,
      }),
    );
    expect(oldTitle).toHaveStyle({ backgroundColor: blue });
    fireEvent.doubleClick(oldTitle);
    const editor = await within(oldTitle).findByDisplayValue(old.name);
    expect(editor).toHaveStyle({
      color: LIBRARY_BLACK,
      backgroundColor: blue,
      fontSize: "22.5px",
    });
    expect(editor.style.fontFamily).toContain("Arial");
    fireEvent.blur(editor);

    const renderSvg = (theme: typeof THEME.LIGHT | typeof THEME.DARK) =>
      exportScene({
        type: "svg",
        data: { elements: app.scene.getNonDeletedElements() },
        config: {
          theme,
          colorLibrary: app.state.colorLibrary,
          frameTitleFontFamily: app.frameTitleFontFamily,
          skipInliningFonts: true,
        },
      });
    const svg = await renderSvg(THEME.LIGHT);
    const titleText = [...svg.querySelectorAll("text")].find(
      (text) => text.textContent === fresh.name,
    )!;
    expect(titleText).toHaveAttribute("fill", LIBRARY_BLACK);
    expect(titleText).toHaveAttribute("font-size", "22.5px");
    const importedTitleText = [...svg.querySelectorAll("text")].find(
      (text) => text.textContent === old.name,
    );
    expect(importedTitleText).toHaveAttribute("font-size", "22.5px");
    expect(titleText).toHaveAttribute(
      "font-family",
      getFontFamilyString({ fontFamily }),
    );
    expect(titleText).toHaveAttribute("stroke", "#ffffff");
    expect(svg.querySelector(`[fill="${blue}"]`)).not.toBeNull();

    API.setAppState({ theme: THEME.DARK });
    const darkBlue = applyDarkModeFilter(blue);
    expect(oldTitle).toHaveStyle({
      backgroundColor: darkBlue,
      color: LIBRARY_BLACK,
    });
    const darkSvg = await renderSvg(THEME.DARK);
    expect(darkSvg.querySelector(`[fill="${darkBlue}"]`)).not.toBeNull();
    expect(darkSvg.querySelector(`rect[stroke="${darkBlue}"]`)).not.toBeNull();
    expect(
      [...darkSvg.querySelectorAll("text")].every(
        (text) => text.getAttribute("fill") === LIBRARY_BLACK,
      ),
    ).toBe(true);
  });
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
    fireEvent.click(
      panel.getByRole("button", { name: "Delete selected color" }),
    );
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
  expect(restoreColorLibrary(app.state.colorLibrary)?.recentlyRemoved).toEqual(
    [],
  );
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
  mouse.downAt(70, 100);
  mouse.moveTo(201, 111);
  mouse.upAt();
  const line = app.scene.getNonDeletedElements().find(isLineElement)!;
  const [x, y] = line.points.at(-1)!;
  expect(line.x + x).toBeCloseTo(205, 6);
  expect(line.y + y).toBeCloseTo(111, 6);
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

it.each(["vertical", "horizontal"] as const)(
  "keeps a %s arrow straight when snapping to offset rectangle midpoints",
  async (direction) => {
    await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
    const { app } = window.h;
    const vertical = direction === "vertical";
    const source = API.createElement({
      type: "rectangle",
      x: 40,
      y: 40,
      width: 120,
      height: 120,
    });
    const target = API.createElement({
      type: "rectangle",
      x: vertical ? 53 : 228,
      y: vertical ? 228 : 53,
      width: 100,
      height: 100,
    });
    API.setElements([source, target]);
    API.setAppState({
      currentItemArrowType: ARROW_TYPE.sharp,
      objectsSnapModeEnabled: true,
      isMidpointSnappingEnabled: true,
      gridModeEnabled: true,
      gridSnapEnabled: false,
    });
    act(() => app.setActiveTool({ type: "arrow" }));
    const mouse = new Pointer("mouse");
    mouse.downAt(vertical ? 100 : 159, vertical ? 159 : 100);
    mouse.moveTo(vertical ? 103 : 224, vertical ? 224 : 103);

    const expectAligned = () => {
      const arrow = app.scene.getNonDeletedElements().find(isArrowElement)!;
      const [dx, dy] = arrow.points[1];
      expect(vertical ? dx : dy).toBeCloseTo(0, 9);
      expect(vertical ? arrow.y + dy : arrow.x + dx).toBeCloseTo(228, 9);
      return arrow;
    };

    expectAligned();
    mouse.upAt();
    const arrow = expectAligned();
    expect(arrow.startBinding?.elementId).toBe(source.id);
    expect(arrow.endBinding).toMatchObject({
      elementId: target.id,
      mode: "orbit",
      snapToEdge: true,
    });
  },
);

it.each([
  { snap: true, startX: 103, endX: 104, endY: 230, mode: "orbit", deltaX: 0 },
  { snap: true, startX: 80, endX: 103, endY: 225, mode: "orbit", deltaX: 23 },
  { snap: false, startX: 100, endX: 103, endY: 225, mode: "orbit", deltaX: 3 },
  { snap: true, startX: 100, endX: 103, endY: 260, mode: "inside", deltaX: 3 },
] as const)(
  "binds an arrow at ($endX, $endY) with object snapping set to $snap",
  async ({ snap, startX, endX, endY, mode, deltaX }) => {
    await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
    const { app } = window.h;
    const target = API.createElement({
      type: "rectangle",
      x: 53,
      y: 228,
      width: 100,
      height: 100,
    });
    API.setElements([target]);
    API.setAppState({
      currentItemArrowType: ARROW_TYPE.sharp,
      objectsSnapModeEnabled: snap,
      isMidpointSnappingEnabled: true,
    });
    act(() => app.setActiveTool({ type: "arrow" }));
    const mouse = new Pointer("mouse");
    mouse.downAt(startX, 150);
    mouse.moveTo(endX, endY);
    mouse.upAt();

    const arrow = app.scene.getNonDeletedElements().find(isArrowElement)!;
    expect(arrow.points[1][0]).toBeCloseTo(deltaX, 0);
    expect(arrow.endBinding).toMatchObject({ elementId: target.id, mode });
    if (deltaX === 0) {
      expect(arrow.points[1][0]).toBeCloseTo(0, 9);
      expect(arrow.y + arrow.points[1][1]).toBeCloseTo(228, 9);
      const restored = restoreElements([target, arrow], null, {
        repairBindings: true,
      }).find(isArrowElement)!;
      expect(restored.endBinding?.fixedPoint[0]).toBe(0.5);
    }
  },
);

it("straightens a bound arrow when its start is dragged back to an edge", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const source = API.createElement({
    type: "rectangle",
    x: 40,
    y: 40,
    width: 120,
    height: 120,
  });
  const target = API.createElement({
    type: "rectangle",
    x: 53,
    y: 228,
    width: 100,
    height: 100,
  });
  const arrow = API.createElement({
    type: "arrow",
    x: 97,
    y: 160,
    width: 6,
    height: 68,
    points: [pointFrom<LocalPoint>(0, 0), pointFrom<LocalPoint>(6, 68)],
    startBinding: {
      elementId: source.id,
      mode: "orbit",
      fixedPoint: [57 / 120, 1],
      snapToEdge: true,
    },
    endBinding: {
      elementId: target.id,
      mode: "orbit",
      fixedPoint: [0.5, 0],
      snapToEdge: true,
    },
  });
  API.setElements([source, target, arrow]);
  API.setAppState({ objectsSnapModeEnabled: true });

  const mouse = new Pointer("mouse");
  mouse.clickAt(100, 194);
  act(() => app.actionManager.executeAction(actionToggleLinearEditor, "ui"));
  mouse.moveTo(97, 160);
  mouse.downAt(97, 160);
  mouse.moveTo(110, 178);
  mouse.moveTo(100, 164);
  mouse.upAt();

  const updated = app.scene.getNonDeletedElements().find(isArrowElement)!;
  expect(updated.startBinding?.elementId).toBe(source.id);
  expect(updated.endBinding?.elementId).toBe(target.id);
  expect(updated.x).toBeCloseTo(103, 9);
  expect(updated.y).toBeCloseTo(160, 9);
  expect(updated.points[1][0]).toBeCloseTo(0, 9);
  expect(updated.y + updated.points[1][1]).toBeCloseTo(228, 9);
});

it.each([
  { tool: "line", elbowed: false, pointer: [193, 80], edge: [205, 90] },
  { tool: "line", elbowed: false, pointer: [193, 124], edge: [205, 135] },
  {
    tool: "line",
    elbowed: false,
    pointer: [201, 91],
    edge: [210.625, 95.625],
    rounded: true,
  },
  { tool: "arrow", elbowed: false, pointer: [193, 80], edge: [205, 90] },
  { tool: "arrow", elbowed: false, pointer: [193, 124], edge: [205, 135] },
  { tool: "arrow", elbowed: true, pointer: [193, 80], edge: [205, 90] },
  { tool: "arrow", elbowed: true, pointer: [193, 124], edge: [205, 135] },
] as const)(
  "snaps a $tool tip to $edge from $pointer with elbow routing set to $elbowed",
  async (example) => {
    const { tool, elbowed, pointer, edge } = example;
    await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
    const { app } = window.h;
    const target = API.createElement({
      type: "rectangle",
      x: 205,
      y: 90,
      width: 110,
      height: 90,
      roundness:
        "rounded" in example ? { type: ROUNDNESS.PROPORTIONAL_RADIUS } : null,
    });
    API.setElements([target]);
    API.setAppState({
      objectsSnapModeEnabled: true,
      gridModeEnabled: true,
      gridSnapEnabled: false,
      currentItemArrowType: elbowed ? ARROW_TYPE.elbow : ARROW_TYPE.sharp,
    });
    act(() => app.setActiveTool({ type: tool }));
    const mouse = new Pointer("mouse");
    mouse.downAt(75, 179);
    mouse.moveTo(...pointer);

    const expectTip = () => {
      const element = app.scene
        .getNonDeletedElements()
        .find(
          (candidate) => isArrowElement(candidate) || isLineElement(candidate),
        )!;
      const [dx, dy] = element.points.at(-1)!;
      expect(element.x + dx).toBeCloseTo(edge[0], 6);
      expect(element.y + dy).toBeCloseTo(edge[1], 6);
      return element;
    };
    expectTip();
    mouse.upAt();
    const element = expectTip();
    if (isArrowElement(element)) {
      expect(element.endBinding).toMatchObject({
        elementId: target.id,
        mode: "orbit",
        snapToEdge: true,
      });
    }
  },
);

it.each(["line", "arrow"] as const)(
  "aligns a dragged interior %s point to both neighboring segments",
  async (type) => {
    await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
    const { app } = window.h;
    const element = API.createElement({
      type,
      x: 70,
      y: 75,
      width: 110,
      height: 85,
      points: [pointFrom(0, 0), pointFrom(65, 42), pointFrom(110, 85)],
    });
    API.setElements([element]);
    API.setAppState({ objectsSnapModeEnabled: true });

    const mouse = new Pointer("mouse");
    mouse.clickAt(102, 96);
    act(() => app.actionManager.executeAction(actionToggleLinearEditor, "ui"));
    mouse.moveTo(135, 117);
    mouse.downAt();
    mouse.moveTo(174, 80);
    mouse.upAt();

    expect(element.points[0]).toEqual([0, 0]);
    expect(element.points[1]).toEqual([110, 0]);
    expect(element.points[2]).toEqual([110, 85]);
  },
);

it.each([
  { tool: "line", arrowType: ARROW_TYPE.sharp },
  { tool: "arrow", arrowType: ARROW_TYPE.sharp },
  { tool: "arrow", arrowType: ARROW_TYPE.elbow },
] as const)(
  "snaps both ends of a $tool ($arrowType) to off-grid corners and midpoints",
  async ({ tool, arrowType }) => {
    await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
    const { app } = window.h;
    const source = API.createElement({
      type: "rectangle",
      x: 45,
      y: 99,
      width: 72,
      height: 76,
      roundness: null,
    });
    const target = API.createElement({
      type: "rectangle",
      x: 365,
      y: 218,
      width: 104,
      height: 78,
      roundness: null,
    });
    API.setElements([source, target]);
    API.setAppState({
      objectsSnapModeEnabled: false,
      gridModeEnabled: true,
      gridSnapEnabled: true,
      gridSize: 80,
      currentItemArrowType: arrowType,
    });
    act(() => app.setActiveTool({ type: tool }));
    const mouse = new Pointer("mouse");
    mouse.downAt(128, 89);
    mouse.moveTo(353, 247);

    const expectLandmarks = () => {
      const connector = app.scene
        .getNonDeletedElements()
        .find((element) => isArrowElement(element) || isLineElement(element))!;
      expect(connector.x).toBeCloseTo(117, 6);
      expect(connector.y).toBeCloseTo(99, 6);
      const [dx, dy] = connector.points.at(-1)!;
      expect(connector.x + dx).toBeCloseTo(365, 6);
      expect(connector.y + dy).toBeCloseTo(257, 6);
      return connector;
    };
    expectLandmarks();
    mouse.upAt();
    const connector = expectLandmarks();
    if (isArrowElement(connector)) {
      expect(connector.startBinding).toMatchObject({
        elementId: source.id,
        snapToEdge: true,
      });
      expect(connector.endBinding).toMatchObject({
        elementId: target.id,
        snapToEdge: true,
      });
    }
  },
);

it("keeps a line on the grid away from object corners and midpoints", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  API.setElements([
    API.createElement({
      type: "rectangle",
      x: 366,
      y: 100,
      width: 100,
      height: 200,
    }),
  ]);
  API.setAppState({
    gridModeEnabled: true,
    gridSnapEnabled: true,
    gridSize: 80,
  });
  act(() => app.setActiveTool({ type: "line" }));
  const mouse = new Pointer("mouse");
  mouse.downAt(89, 151);
  mouse.moveTo(362, 238);
  mouse.upAt();

  const line = app.scene.getNonDeletedElements().find(isLineElement)!;
  const [dx, dy] = line.points.at(-1)!;
  expect([line.x, line.y]).toEqual([80, 160]);
  expect([line.x + dx, line.y + dy]).toEqual([400, 240]);
});
