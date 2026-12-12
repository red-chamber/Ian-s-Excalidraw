import { getFontString } from "@excalidraw/common";
import {
  fitShapeTextBox,
  fitShapeToText,
  getLineHeightInPx,
  getLineWidth,
  measureTextElementRuns,
  getBoundTextElement,
  getShapeTextLayout,
  getShapeTextGeometry,
  isShapeTextBoxInside,
  isNonDeletedElement,
  moveShapeTextBox,
  loadMathText,
} from "@excalidraw/element";

import { CaptureUpdateAction } from "@excalidraw/history";

import { restoreElements } from "../data/restore";
import { Excalidraw } from "../index";
import { exportScene } from "../scene/export";

import { API } from "./helpers/api";
import { Pointer, UI } from "./helpers/ui";
import type { NormalizedZoomValue } from "../types";

import { getTextEditor, updateTextEditor } from "./queries/dom";
import {
  act,
  fireEvent,
  GlobalTestState,
  render,
  screen,
  waitFor,
  within,
} from "./test-utils";

const drawRectangle = (mouse: Pointer) => {
  UI.clickTool("rectangle");
  mouse.downAt(100, 100);
  mouse.moveTo(360, 280);
  mouse.upAt();
  const { scene } = window.h.app;
  const rectangle = scene
    .getNonDeletedElements()
    .find((el) => el.type === "rectangle")!;
  const label = getBoundTextElement(
    rectangle,
    scene.getNonDeletedElementsMap(),
  )!;
  return { scene, rectangle, label };
};

it("creates one bound text box, routes context menus, and constrains dragging and handle resizing", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const mouse = new Pointer("mouse");
  const { scene, rectangle, label } = drawRectangle(mouse);

  expect(app.isToolSupported("text")).toBe(false);
  expect(label.containerId).toBe(rectangle.id);
  expect(label.shapeTextBox).toEqual(fitShapeTextBox(rectangle));
  expect(
    restoreElements(scene.getElementsIncludingDeleted(), null, {
      repairBindings: true,
      deleteInvisibleElements: true,
    }).some((element) => element.id === label.id && !element.isDeleted),
  ).toBe(true);

  mouse.rightClickAt(rectangle.x, rectangle.y + rectangle.height / 2);
  expect(await screen.findByTestId("objectStyle")).toBeInTheDocument();
  expect(screen.queryByTestId("autoFitCardToText")).toBeNull();

  mouse.rightClickAt(label.x + label.width / 2, label.y + label.height / 2);
  expect(await screen.findByTestId("textFormat")).toBeInTheDocument();
  expect(screen.queryByTestId("arrange")).toBeNull();
  expect(screen.queryByTestId("fitShapeText")).toBeNull();
  expect(screen.queryByTestId("autoFitCardToText")).toBeNull();

  const before = scene.getNonDeletedElement(label.id)!;
  expect(before.type).toBe("text");
  mouse.downAt(before.x + before.width / 2, before.y + before.height / 2);
  mouse.moveTo(before.x + before.width / 2 + 80, before.y + before.height / 2);
  mouse.upAt();
  const moved = getBoundTextElement(
    rectangle,
    scene.getNonDeletedElementsMap(),
  )!;
  expect(moved.x).toBeGreaterThan(before.x - 1);
  expect(moved.shapeTextBox!.x).toBeGreaterThan(fitShapeTextBox(rectangle).x);
  expect(isShapeTextBoxInside(rectangle, moved.shapeTextBox!)).toBe(true);

  mouse.downAt(moved.x + moved.width + 3, moved.y + moved.height + 3);
  mouse.moveTo(moved.x + moved.width - 52, moved.y + moved.height - 24);
  mouse.upAt();
  const resized = getBoundTextElement(
    rectangle,
    scene.getNonDeletedElementsMap(),
  )!;
  expect(resized.shapeTextBox!.width).toBeLessThan(
    fitShapeTextBox(rectangle).width,
  );
  expect(resized.shapeTextBox!.height).toBeLessThan(
    fitShapeTextBox(rectangle).height,
  );
  expect(isShapeTextBoxInside(rectangle, resized.shapeTextBox!)).toBe(true);

  const textX = resized.x;
  const shapeX = rectangle.x;
  API.setSelectedElements([rectangle]);
  mouse.downAt(rectangle.x + 1, rectangle.y + rectangle.height / 2);
  mouse.moveTo(shapeX + 81, rectangle.y + rectangle.height / 2);
  mouse.upAt();
  expect(rectangle.x - shapeX).toBeCloseTo(80, 0);
  expect(resized.x - textX).toBeCloseTo(rectangle.x - shapeX, 2);
});

it.each([0.5, 2])(
  "fits card text from an initial scale of %s",
  async (scale) => {
    await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
    const { app } = window.h;
    const originalText = "Text";
    const sample = API.createElement({ type: "text", text: originalText });
    const textWidth = getLineWidth(
      originalText,
      getFontString(sample),
      app.renderEnvironment,
    );
    const textHeight = getLineHeightInPx(sample.fontSize, sample.lineHeight);
    const card = API.createElement({
      type: "rectangle",
      x: 100,
      y: 100,
      width: textWidth * scale,
      height: textHeight * scale,
    });
    const label = {
      ...sample,
      containerId: card.id,
      ...getShapeTextLayout(card, sample, fitShapeTextBox(card)),
    };
    act(() =>
      app.updateScene({
        elements: [
          { ...card, boundElements: [{ id: label.id, type: "text" }] },
          label,
        ],
        captureUpdate: CaptureUpdateAction.NEVER,
      }),
    );
    const mouse = new Pointer("mouse");
    mouse.rightClickAt(label.x + label.width / 2, label.y + label.height / 2);
    fireEvent.click(await screen.findByTestId("autoFitCardToText"));
    const fitted = () => app.scene.getNonDeletedElement(card.id)!;
    await waitFor(() =>
      expect(fitted().width * fitted().height).toBeCloseTo(
        textWidth * textHeight * 1.3,
      ),
    );
    expect(fitted()).toMatchObject({ x: 100, y: 100 });
    expect(fitted().width / fitted().height).toBeCloseTo(
      textWidth / textHeight,
    );
    const fittedLabel = getBoundTextElement(
      fitted(),
      app.scene.getNonDeletedElementsMap(),
    )!;
    const padding = fittedLabel.x - fitted().x;
    expect(padding).toBeGreaterThan(0);
    expect(fittedLabel.y - fitted().y).toBeCloseTo(padding);
    expect(
      fitted().x + fitted().width - fittedLabel.x - fittedLabel.width,
    ).toBeCloseTo(padding);
    expect(
      fitted().y + fitted().height - fittedLabel.y - fittedLabel.height,
    ).toBeCloseTo(padding);
    expect(fittedLabel).toMatchObject({ originalText, text: originalText });
    expect(fittedLabel.height).toBeGreaterThanOrEqual(textHeight);
    act(() => app.actionManager.executeAction(app.actionManager.actions.undo));
    expect(fitted().width).toBeCloseTo(textWidth * scale);
    expect(fitted().height).toBeCloseTo(textHeight * scale);
  },
);

it("keeps all four insets equal when a narrow card wraps its text", () => {
  const card = API.createElement({ type: "rectangle", width: 60, height: 160 });
  const label = API.createElement({
    type: "text",
    text: "A narrow card has to wrap this text onto several lines.",
  });
  const fitted = fitShapeToText(card, label)!;
  const horizontalPadding = (fitted.card.width - fitted.text.width) / 2;
  const verticalPadding = (fitted.card.height - fitted.text.height) / 2;
  expect(horizontalPadding).toBeGreaterThan(0);
  expect(verticalPadding).toBeCloseTo(horizontalPadding);
  const lines = fitted.text.text.split("\n");
  expect(lines.length).toBeGreaterThan(1);
  expect(
    lines.length * getLineHeightInPx(label.fontSize, label.lineHeight),
  ).toBeLessThanOrEqual(fitted.text.height);
  for (const line of lines) {
    expect(getLineWidth(line, getFontString(label))).toBeLessThanOrEqual(
      fitted.text.width,
    );
  }
});

it("remembers the text color chosen from the card text appearance menu", async () => {
  await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }} />,
  );
  const { app } = window.h;
  const { label } = drawRectangle(new Pointer("mouse"));
  const previousStroke = app.state.currentItemStrokeColor;
  new Pointer("mouse").rightClickAt(
    label.x + label.width / 2,
    label.y + label.height / 2,
  );
  fireEvent.keyDown(await screen.findByTestId("objectStyle"), {
    key: "ArrowRight",
  });
  const colors = await screen.findByRole("group", { name: "Text color" });
  fireEvent.click(within(colors).getByRole("button", { name: "#FFFFFF" }));
  expect(app.scene.getNonDeletedElement(label.id)?.strokeColor).toBe("#ffffff");
  expect(app.state.currentItemStrokeColor).toBe(previousStroke);
  const next = API.createElement({
    type: "rectangle",
    x: 400,
    y: 100,
    width: 180,
    height: 120,
  });
  act(() => app.scene.insertElement(next));
  act(() => app.text.ensureShapeTextBox(next));
  expect(
    getBoundTextElement(next, app.scene.getNonDeletedElementsMap())
      ?.strokeColor,
  ).toBe("#ffffff");
});

it("selects a card and opens its text inside a filled frame added above it", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const frame = API.createElement({
    type: "frame",
    x: 30,
    y: 30,
    width: 480,
    height: 340,
    backgroundColor: "#fff",
  });
  const card = API.createElement({
    type: "rectangle",
    x: 100,
    y: 100,
    width: 200,
    height: 140,
    frameId: frame.id,
  });
  API.setElements([card, frame]);
  act(() => app.text.ensureShapeTextBox(card));
  const label = getBoundTextElement(
    card,
    app.scene.getNonDeletedElementsMap(),
  )!;
  const mouse = new Pointer("mouse");
  mouse.clickAt(50, 50);
  expect(app.state.selectedElementIds).toEqual({ [frame.id]: true });
  mouse.clickAt(card.x + 2, card.y + card.height / 2);
  expect(app.state.selectedElementIds).toEqual({ [card.id]: true });

  const x = label.x + label.width / 2;
  const y = label.y + label.height / 2;
  mouse.clickAt(x, y);
  mouse.doubleClickAt(x, y);
  expect(app.state.editingTextElement?.id).toBe(label.id);
  expect(await getTextEditor()).toBeInTheDocument();
});

it("double-clicks through a frame background to select the text in an imported card group", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const frame = API.createElement({
    type: "frame",
    x: 30,
    y: 30,
    width: 450,
    height: 300,
    backgroundColor: "#fff",
  });
  const card = API.createElement({
    type: "rectangle",
    x: 90,
    y: 90,
    width: 200,
    height: 140,
    frameId: frame.id,
    groupIds: ["card_imported"],
    backgroundColor: "#d0ebff",
  });
  const label = API.createElement({
    type: "text",
    text: "Imported card",
    x: 110,
    y: 110,
    frameId: frame.id,
    groupIds: card.groupIds,
  });
  API.setElements([card, label, frame]);
  const mouse = new Pointer("mouse");
  mouse.clickAt(120, 120);
  mouse.doubleClickAt(120, 120);

  expect(app.state.selectedElementIds).toEqual({ [label.id]: true });
  expect(app.state.editingGroupId).toBe("card_imported");
});

it("edits and clips native LaTeX in a fixed box, including after restoring it", async () => {
  await loadMathText();
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const mouse = new Pointer("mouse");
  const { scene, rectangle, label } = drawRectangle(mouse);
  const size = { width: rectangle.width, height: rectangle.height };
  mouse.rightClickAt(label.x + 40, label.y + 30);
  fireEvent.click(await screen.findByTestId("editShapeText"));
  const source = "Inline $x^2$\n$$\\frac{1}{2}$$";
  updateTextEditor(await getTextEditor(), source);
  const editor = await screen.findByRole(
    "textbox",
    { name: "Text with LaTeX formulas" },
    { timeout: 6000 },
  );
  await waitFor(() => expect(editor.querySelector("svg path")).not.toBeNull());
  fireEvent.keyDown(editor, { key: "Escape" });

  const bound = getBoundTextElement(
    rectangle,
    scene.getNonDeletedElementsMap(),
  )!;
  expect(bound.originalText).toBe(source);
  expect(rectangle).toMatchObject(size);
  mouse.rightClickAt(bound.x + bound.width / 2, bound.y + bound.height / 2);
  fireEvent.click(await screen.findByTestId("autoFitCardToText"));
  await waitFor(() => expect(rectangle.width).toBeLessThan(size.width));
  const layout = measureTextElementRuns(
    bound,
    bound.width,
    window.h.app.renderEnvironment,
  )!;
  expect(
    layout.lines.some((line) => line.runs.some((run) => run.type === "math")),
  ).toBe(true);
  expect(layout.width).toBeLessThanOrEqual(bound.width);
  expect(layout.height).toBeLessThanOrEqual(bound.height);
  const padding = (rectangle.width - bound.width) / 2;
  expect(padding).toBeGreaterThan(0);
  expect((rectangle.height - bound.height) / 2).toBeCloseTo(padding);
  const restored = restoreElements(scene.getElementsIncludingDeleted(), null, {
    repairBindings: true,
  });
  expect(restored.find((el) => el.id === bound.id)).toMatchObject({
    originalText: source,
    shapeTextBox: bound.shapeTextBox,
  });

  const svg = await exportScene({
    type: "svg",
    data: { elements: restored.filter(isNonDeletedElement), files: {} },
  });
  expect(svg.querySelector("clipPath[id^='shape-text-clip-']")).not.toBeNull();
  expect(svg.querySelector("image")).toBeNull();

  act(() => {
    scene.mutateElement(bound, {
      originalText: "",
      ...getShapeTextLayout(rectangle, bound, bound.shapeTextBox!, ""),
    });
  });
  expect(
    getBoundTextElement(rectangle, scene.getNonDeletedElementsMap()),
  ).not.toBeNull();
});

it("uses a numeric font size and draws a cheap ellipsis at unreadable zoom", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const mouse = new Pointer("mouse");
  const { scene, rectangle, label } = drawRectangle(mouse);
  mouse.rightClickAt(label.x + 40, label.y + 35);
  fireEvent.keyDown(await screen.findByTestId("textFormat"), {
    key: "ArrowRight",
  });
  const fontSize = await screen.findByRole("spinbutton", {
    name: "Font size (px)",
  });
  fireEvent.change(fontSize, { target: { value: "31" } });
  fireEvent.blur(fontSize);
  const current = getBoundTextElement(
    rectangle,
    scene.getNonDeletedElementsMap(),
  )!;
  expect(current.fontSize).toBe(31);
  expect(current.shapeTextBox).toEqual(label.shapeTextBox);

  const source = "visible only at a readable scale";
  act(() => {
    scene.mutateElement(current, {
      originalText: source,
      ...getShapeTextLayout(rectangle, current, current.shapeTextBox!, source),
    });
  });
  const context = GlobalTestState.canvas.getContext(
    "2d",
  ) as CanvasRenderingContext2D & {
    __getEvents: () => Array<{ type: string; props: { text?: string } }>;
  };
  API.setAppState({
    zoom: { value: 0.2 as NormalizedZoomValue },
    scrollX: 0,
    scrollY: 0,
    width: 800,
    height: 600,
  });
  expect(
    window.h.app.visibleElements.some((el) => el.id === rectangle.id),
  ).toBe(true);
  await waitFor(() =>
    expect(
      context
        .__getEvents()
        .some(
          (event) => event.type === "fillText" && event.props.text === "...",
        ),
    ).toBe(true),
  );
});

it.each(["rectangle", "ellipse", "diamond"] as const)(
  "keeps a rotated %s text box inside its shape",
  (type) => {
    const parent = API.createElement({
      type,
      x: 10,
      y: 20,
      width: 200,
      height: 100,
      angle: (Math.PI / 2) as import("@excalidraw/math").Radians,
    });
    const label = API.createElement({ type: "text", text: "Fit this label" });
    const fitted = fitShapeToText(parent, label)!;
    // For 90° rotation, the visual top-left corner has these coordinates.
    const corner = ({ x, y, width, height }: typeof fitted.card) => [
      x + (width + height) / 2,
      y + (height - width) / 2,
    ];
    corner(fitted.card).forEach((coordinate, index) => {
      expect(coordinate).toBeCloseTo(corner(parent)[index]);
    });
    expect(
      isShapeTextBoxInside(
        { ...parent, ...fitted.card },
        fitted.text.shapeTextBox,
      ),
    ).toBe(true);

    const centered = fitShapeTextBox(parent);
    const smaller = moveShapeTextBox(parent, centered, 30, -35, "se");
    expect(isShapeTextBoxInside(parent, smaller)).toBe(true);
    expect(smaller.width).toBeLessThan(centered.width);
    expect(smaller.height).toBeLessThan(centered.height);
    const moved = moveShapeTextBox(parent, smaller, 0, 1000);
    expect(isShapeTextBoxInside(parent, moved)).toBe(true);
    expect(moved.width).toBeCloseTo(smaller.width);
    expect(getShapeTextGeometry(parent, moved).y).toBeGreaterThan(
      getShapeTextGeometry(parent, smaller).y,
    );
  },
);
