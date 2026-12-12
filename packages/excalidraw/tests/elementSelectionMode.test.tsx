import { isTextElement } from "@excalidraw/element";
import { sceneCoordsToViewportCoords } from "@excalidraw/common";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Keyboard, Pointer } from "./helpers/ui";
import {
  act,
  fireEvent,
  GlobalTestState,
  render,
  screen,
  waitFor,
  withExcalidrawDimensions,
  within,
} from "./test-utils";

it("resizes a grouped card along just its horizontal axis", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const card = API.createElement({
    type: "rectangle",
    x: 60,
    y: 80,
    width: 160,
    height: 100,
    groupIds: ["legacy-card"],
  });
  const text = API.createElement({
    type: "text",
    x: 80,
    y: 100,
    text: "Card label",
    width: 80,
    height: 20,
    groupIds: ["legacy-card"],
  });
  API.setElements([card, text]);
  API.setSelectedElements([card, text]);
  const mouse = new Pointer("mouse");
  mouse.downAt(224, 130);
  mouse.moveTo(264, 130);
  mouse.upAt();

  expect(window.h.app.scene.getNonDeletedElement(card.id)).toMatchObject({
    width: 200,
    height: 100,
  });
  expect(window.h.app.scene.getNonDeletedElement(text.id)).toMatchObject({
    height: text.height,
    fontSize: text.fontSize,
  });
});

it("changes the height of a card's bound text box without changing its width", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const card = API.createElement({
    type: "rectangle",
    x: 60,
    y: 80,
    width: 160,
    height: 100,
  });
  API.setElements([card]);
  act(() => app.text.ensureShapeTextBox(card));
  const text = app.scene.getNonDeletedElements().find(isTextElement)!;
  const { x, y, width, height, fontSize } = text;
  API.setSelectedElements([text]);

  const mouse = new Pointer("mouse");
  mouse.downAt(x + width / 2, y + height + 4);
  mouse.moveTo(x + width / 2, y + height - 16);
  mouse.upAt();

  expect(app.scene.getNonDeletedElement(text.id)).toMatchObject({
    width,
    height: height - 20,
    fontSize,
  });
  expect(app.scene.getNonDeletedElement(card.id)?.height).toBe(100);
});

it("Ctrl-click toggles individual cards in a filled frame and keeps the other selections", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const frame = API.createElement({
    type: "frame",
    x: 40,
    y: 40,
    width: 400,
    height: 200,
    backgroundColor: "#fff",
  });
  const first = API.createElement({
    type: "rectangle",
    x: 80,
    y: 80,
    width: 100,
    height: 80,
    frameId: frame.id,
    groupIds: ["cards"],
    backgroundColor: "#d0ebff",
  });
  const second = API.createElement({
    type: "rectangle",
    x: 240,
    y: 80,
    width: 100,
    height: 80,
    frameId: frame.id,
    groupIds: first.groupIds,
    backgroundColor: "#d0ebff",
  });
  API.setElements([first, second, frame]);
  act(() => app.text.ensureShapeTextBox(second));
  const mouse = new Pointer("mouse");
  Keyboard.withModifierKeys({ ctrl: true }, () => {
    mouse.clickAt(110, 120);
    expect(app.state.selectedElementIds).toEqual({ [first.id]: true });
    mouse.clickAt(241, 120);
    expect(app.state.selectedElementIds).toEqual({
      [first.id]: true,
      [second.id]: true,
    });
    mouse.clickAt(480, 240);
    expect(app.state.selectedElementIds).toEqual({
      [first.id]: true,
      [second.id]: true,
    });
    mouse.clickAt(110, 120);
    expect(app.state.selectedElementIds).toEqual({ [second.id]: true });
  });
  mouse.clickAt(480, 240);
  expect(app.state.selectedElementIds).toEqual({});

  Keyboard.withModifierKeys({ ctrl: true }, () => {
    mouse.clickAt(110, 120);
    mouse.clickAt(241, 120);
  });
  mouse.rightClickAt(280, 120);
  expect(await screen.findByTestId("objectStyle")).toBeInTheDocument();
  expect(app.state.selectedElementIds).toEqual({
    [first.id]: true,
    [second.id]: true,
  });
});

it("Ctrl-click adds a bound text box to the selection and exposes common properties on right-click", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const frame = API.createElement({
    type: "frame",
    x: 20,
    y: 20,
    width: 400,
    height: 200,
    backgroundColor: "#fff",
  });
  const first = API.createElement({
    type: "rectangle",
    x: 40,
    y: 40,
    width: 140,
    height: 140,
    frameId: frame.id,
  });
  const second = API.createElement({
    type: "rectangle",
    x: 240,
    y: 40,
    width: 140,
    height: 140,
    frameId: frame.id,
  });
  API.setElements([first, second, frame]);
  act(() => app.text.ensureShapeTextBox(second));
  const label = app.scene.getNonDeletedElements().find(isTextElement)!;
  const mouse = new Pointer("mouse");
  mouse.clickAt(40, 100);
  Keyboard.withModifierKeys({ ctrl: true }, () => {
    mouse.clickAt(300, 100);
    mouse.clickAt(300, 100);
    expect(app.state.selectedElementIds).toEqual({ [first.id]: true });
    mouse.doubleClickAt(300, 100);
    expect(app.state.editingTextElement).toBeNull();
    mouse.clickAt(300, 100);
  });
  expect(app.state.selectedElementIds).toEqual({
    [first.id]: true,
    [label.id]: true,
  });

  mouse.rightClickAt(300, 100);
  const style = await screen.findByTestId("objectStyle");
  expect(app.state.selectedElementIds).toEqual({
    [first.id]: true,
    [label.id]: true,
  });
  expect(screen.queryByTestId("editShapeText")).toBeNull();
  fireEvent.keyDown(style, { key: "ArrowRight" });
  expect(
    await screen.findByRole("spinbutton", { name: "Opacity" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "Background" })).toBeNull();
});

it("shows element IDs and applies a common property to exactly the cards selected in the sidebar", async () => {
  const { container } = await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }} />,
  );
  const { app } = window.h;
  await withExcalidrawDimensions({ width: 1440, height: 900 }, async () => {
    const frame = API.createElement({
      type: "frame",
      x: 30,
      y: 35,
      width: 500,
      height: 320,
    });
    const firstCard = API.createElement({
      type: "rectangle",
      frameId: frame.id,
      x: 70,
      y: 75,
    });
    const secondCard = API.createElement({
      type: "rectangle",
      frameId: frame.id,
      x: 235,
      y: 75,
      backgroundColor: "#fff",
    });
    const text = API.createElement({
      type: "text",
      text: "Body text",
      x: 85,
      y: 95,
      frameId: frame.id,
    });
    API.setElements([frame, firstCard, secondCard, text]);
    API.setAppState({ width: 1440, height: 900, scrollX: 0, scrollY: 0 });
    const interactive = GlobalTestState.interactiveCanvas.getContext("2d")!;
    const fillText = vi.spyOn(interactive, "fillText");
    const toggle = screen.getByRole("button", { name: "Multi-select mode" });
    fireEvent.click(toggle);
    const sidebar = container.querySelector<HTMLElement>(
      ".element-selection-sidebar",
    )!;
    const panel = within(sidebar);

    expect(panel.getAllByRole("checkbox")).toHaveLength(4);
    await waitFor(() => {
      expect(fillText.mock.calls.map(([label]) => label)).toEqual(
        expect.arrayContaining(["frame-1", "card-1", "card-2", "text-1"]),
      );
    });
    const mouse = new Pointer("mouse");
    const { x, y } = sceneCoordsToViewportCoords(
      { sceneX: secondCard.x + 50, sceneY: secondCard.y + 50 },
      app.state,
    );
    Keyboard.withModifierKeys({ ctrl: true }, () => {
      mouse.clickAt(x, y);
      expect(app.state.selectedElementIds).toEqual({ [secondCard.id]: true });
      expect(panel.getByRole("checkbox", { name: "card-2" })).toBeChecked();
      mouse.clickAt(x, y);
      expect(panel.getByRole("checkbox", { name: "card-2" })).not.toBeChecked();
    });
    fireEvent.click(panel.getByRole("checkbox", { name: "card-1" }));
    fireEvent.click(panel.getByRole("checkbox", { name: "card-2" }));
    fireEvent.click(panel.getByRole("button", { name: "Select" }));
    expect(
      app.scene.getSelectedElements(app.state).map(({ id }) => id),
    ).toEqual([firstCard.id, secondCard.id]);
    const colors = panel.getByRole("group", { name: "Background" });
    fireEvent.click(within(colors).getByRole("button", { name: "#1971C2" }));
    expect(app.scene.getNonDeletedElement(firstCard.id)?.backgroundColor).toBe(
      "#1971c2",
    );
    expect(app.scene.getNonDeletedElement(secondCard.id)?.backgroundColor).toBe(
      "#1971c2",
    );
    expect(app.scene.getNonDeletedElement(frame.id)?.backgroundColor).toBe(
      frame.backgroundColor,
    );
    expect(app.scene.getNonDeletedElement(text.id)).toMatchObject({
      text: "Body text",
    });

    fireEvent.click(panel.getByRole("checkbox", { name: "text-1" }));
    fireEvent.click(panel.getByRole("button", { name: "Select" }));
    expect(panel.queryByRole("group", { name: "Background" })).toBeNull();
    expect(
      panel.getByRole("spinbutton", { name: "Opacity" }),
    ).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(container.querySelector(".element-selection-sidebar")).toBeNull();
  });
});

it("selects all editable text and applies formatting to locally styled letters", async () => {
  const { container } = await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }} />,
  );
  const { app } = window.h;
  const cards = [0, 1, 2].map((index) =>
    API.createElement({ type: "rectangle", x: 50 + index * 150, y: 50 }),
  );
  API.setElements(cards);
  act(() => {
    cards.forEach((card) => app.text.ensureShapeTextBox(card));
  });
  const [first, second, locked] = app.scene
    .getNonDeletedElements()
    .filter(isTextElement);
  act(() => {
    app.scene.mutateElement(first, {
      fontSize: 20,
      originalText: "Mixed styles",
      textStyles: [
        { from: 0, to: 5, fontSize: 34, bold: true, color: "#1971c2" },
      ],
    });
    app.scene.mutateElement(second, {
      fontSize: 20,
      originalText: "Small and italic",
      textStyles: [{ from: 0, to: 5, fontSize: 12, italic: true }],
    });
    app.scene.mutateElement(cards[2], { locked: true });
    app.scene.mutateElement(locked, {
      fontSize: 20,
      originalText: "Locked",
      textStyles: [{ from: 0, to: 6, fontSize: 36 }],
    });
  });
  API.setSelectedElements([cards[0]]);
  fireEvent.click(screen.getByRole("button", { name: "Multi-select mode" }));
  const panel = within(
    container.querySelector<HTMLElement>(".element-selection-sidebar")!,
  );
  fireEvent.click(panel.getByRole("button", { name: "Select all text" }));
  expect(app.state.selectedElementIds).toEqual({
    [first.id]: true,
    [second.id]: true,
  });

  const fontSize = panel.getByRole("spinbutton", { name: "Font size (px)" });
  expect(fontSize).toHaveDisplayValue("");
  fireEvent.change(fontSize, { target: { value: "20" } });
  fireEvent.blur(fontSize);
  const read = (id: string) => app.scene.getNonDeletedElement(id);
  expect(read(first.id)).toMatchObject({
    fontSize: 20,
    textStyles: [{ from: 0, to: 5, bold: true, color: "#1971c2" }],
  });
  expect(read(second.id)).toMatchObject({
    fontSize: 20,
    textStyles: [{ from: 0, to: 5, italic: true }],
  });
  expect(read(first.id)).not.toHaveProperty("textStyles.0.fontSize");
  expect(read(second.id)).not.toHaveProperty("textStyles.0.fontSize");
  expect(panel.getByRole("spinbutton", { name: "Font size (px)" })).toHaveValue(
    20,
  );

  const colors = panel.getByRole("group", { name: "Text color" });
  fireEvent.click(within(colors).getByRole("button", { name: "#FFFFFF" }));
  expect(read(first.id)).toMatchObject({
    strokeColor: "#ffffff",
    textStyles: [{ from: 0, to: 5, bold: true }],
  });
  expect(read(first.id)).not.toHaveProperty("textStyles.0.color");
  expect(read(second.id)).toMatchObject({
    strokeColor: "#ffffff",
    textStyles: [{ from: 0, to: 5, italic: true }],
  });
  expect(read(locked.id)).toMatchObject({
    textStyles: [{ from: 0, to: 6, fontSize: 36 }],
  });
  expect(read(cards[0].id)?.strokeColor).toBe("#000000");
});

it("selects regex matches by display ID or source text and keeps the selection on invalid or empty results", async () => {
  const { container } = await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true }} />,
  );
  const { app } = window.h;
  const frame = API.createElement({ type: "frame", width: 400, height: 240 });
  const card = API.createElement({
    type: "rectangle",
    frameId: frame.id,
    x: 40,
    y: 40,
  });
  const otherCard = API.createElement({ type: "rectangle", x: 450, y: 40 });
  API.setElements([frame, card, otherCard]);
  act(() => app.text.ensureShapeTextBox(card));
  const label = app.scene.getNonDeletedElements().find(isTextElement)!;
  act(() => {
    app.scene.mutateElement(label, {
      text: "动态\n规划入门",
      originalText: "动态规划入门",
    });
  });

  fireEvent.click(screen.getByRole("button", { name: "Multi-select mode" }));
  const panel = within(
    container.querySelector<HTMLElement>(".element-selection-sidebar")!,
  );
  fireEvent.click(panel.getByText("Find by regex"));
  const pattern = panel.getByRole("textbox", { name: "Regular expression" });
  const apply = panel.getByRole("button", { name: "Find and select" });
  const search = (value: string) => {
    fireEvent.change(pattern, { target: { value } });
    fireEvent.click(apply);
  };
  const frameAndCard = { [frame.id]: true, [card.id]: true };

  expect(apply).toBeDisabled();
  search("^(?:frame|card)-1$");
  expect(app.state.selectedElementIds).toEqual(frameAndCard);
  expect(panel.getByRole("checkbox", { name: "card-1" })).toBeChecked();
  expect(panel.getByRole("status")).toHaveTextContent("Matched 2");

  fireEvent.click(panel.getByRole("checkbox", { name: "card-2" }));
  fireEvent.click(apply);
  expect(panel.getByRole("checkbox", { name: "card-2" })).not.toBeChecked();
  expect(app.state.selectedElementIds).toEqual(frameAndCard);

  search("[");
  expect(pattern).toHaveAttribute("aria-invalid", "true");
  expect(panel.getByRole("status")).toHaveTextContent(
    "Invalid regular expression",
  );
  expect(app.state.selectedElementIds).toEqual(frameAndCard);
  search("^arrow-");
  expect(panel.getByRole("status")).toHaveTextContent("No matching elements");
  expect(app.state.selectedElementIds).toEqual(frameAndCard);

  fireEvent.change(panel.getByRole("combobox", { name: "Search in" }), {
    target: { value: "text" },
  });
  search("^动态规划");
  expect(app.state.selectedElementIds).toEqual({ [label.id]: true });
  expect(panel.getByRole("checkbox", { name: "text-1" })).toBeChecked();
  expect(panel.getByRole("checkbox", { name: "frame-1" })).not.toBeChecked();
});
