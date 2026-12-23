import {
  getBoundTextElement,
  appendTableToSvg,
  getTableCellIndex,
  getTableCellText,
  getTableContentSize,
  TABLE_DEFAULT_CELL_HEIGHT,
  TABLE_FONT_SIZE,
  TABLE_MAX_DIMENSION,
  isTableElement,
  measureTextElementRuns,
} from "@excalidraw/element";

import { actionChangeStrokeColor } from "../actions/actionProperties";
import { restoreElements } from "../data/restore";
import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Pointer } from "./helpers/ui";
import { act, fireEvent, render, screen, within } from "./test-utils";

it("inserts one table from the size grid and saves edited cells as scene data", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  fireEvent.click(screen.getByTitle("More tools"));
  fireEvent.click(screen.getByTestId("toolbar-table"));
  const picker = within(screen.getByRole("dialog", { name: "Insert table" }));
  const size = picker.getByRole("button", { name: "2 rows × 3 columns" });
  fireEvent.pointerEnter(size);
  expect(size).toHaveAttribute("data-highlighted", "true");
  fireEvent.click(size);

  const [table] = app.scene.getNonDeletedElements();
  expect(isTableElement(table) && table.table).toEqual({
    rows: 2,
    columns: 3,
    cells: ["", "", "", "", "", ""],
  });
  expect(app.scene.getNonDeletedElements()).toHaveLength(1);

  act(() => app.setOpenDialog({ name: "editTable", elementId: table.id }));
  const editor = within(screen.getByRole("dialog", { name: "Edit table" }));
  fireEvent.change(editor.getByRole("textbox", { name: "Row 2, column 3" }), {
    target: { value: "Cell value" },
  });
  fireEvent.click(editor.getByRole("button", { name: "Confirm" }));
  const [restored] = restoreElements(app.scene.getNonDeletedElements(), null);
  expect(isTableElement(restored) && restored.table.cells[5]).toBe(
    "Cell value",
  );
});

it("renders three heading sizes while keeping the source markers", () => {
  const source = "# Large\n## Medium\n### Small\nBody";
  const label = API.createElement({ type: "text", text: source, fontSize: 20 });
  const layout = measureTextElementRuns(label, Infinity)!;
  expect(label.originalText).toBe(source);
  expect(layout.text).toBe("Large\nMedium\nSmall\nBody");
  expect(layout.lines.map((line) => line.runs[0])).toMatchObject([
    { style: { fontSize: 32, bold: true } },
    { style: { fontSize: 28, bold: true } },
    { style: { fontSize: 24, bold: true } },
    { style: undefined },
  ]);
});

it("keeps the card stroke separate from the frame and defaults to left aligned text", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const frame = API.createElement({
    type: "frame",
    x: 50,
    y: 50,
    width: 450,
    height: 350,
  });
  const firstCard = API.createElement({ type: "rectangle", x: 600, y: 60 });
  API.setElements([frame, firstCard]);
  API.setSelectedElements([firstCard]);
  act(() =>
    app.actionManager.executeAction(actionChangeStrokeColor, "ui", {
      color: "#dc2626",
    }),
  );
  API.setSelectedElements([frame]);
  act(() =>
    app.actionManager.executeAction(actionChangeStrokeColor, "ui", {
      color: "#2563eb",
    }),
  );
  fireEvent.click(screen.getByTestId("toolbar-rectangle"));
  const mouse = new Pointer("mouse");
  mouse.downAt(100, 100);
  mouse.moveTo(240, 210);
  mouse.upAt();

  const card = app.scene
    .getNonDeletedElements()
    .find(
      (element) => element.type === "rectangle" && element.id !== firstCard.id,
    )!;
  expect(card).toMatchObject({ frameId: frame.id, strokeColor: "#dc2626" });
  expect(
    getBoundTextElement(card, app.scene.getNonDeletedElementsMap())?.textAlign,
  ).toBe("left");
});

it("deletes draft rows and columns while keeping unsaved values in the surviving cells", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  act(() => app.insertTable(3, 3));
  const [table] = app.scene.getNonDeletedElements();
  act(() => app.setOpenDialog({ name: "editTable", elementId: table.id }));
  const editor = within(screen.getByRole("dialog", { name: "Edit table" }));
  const retained = editor.getByRole("textbox", { name: "Row 3, column 3" });
  const longValue = "这是需要自动换行并完整显示的一段很长的单元格文字。".repeat(
    6,
  );
  fireEvent.input(retained, { target: { value: longValue } });
  expect(retained.parentElement).toHaveAttribute("data-value", longValue);
  fireEvent.click(editor.getByRole("button", { name: "Select row 2" }));
  fireEvent.click(editor.getByRole("button", { name: "Delete row 2" }));
  fireEvent.click(editor.getByRole("button", { name: "Select column 2" }));
  fireEvent.click(editor.getByRole("button", { name: "Delete column 2" }));
  expect(editor.getByRole("textbox", { name: "Row 2, column 2" })).toHaveValue(
    longValue,
  );
  expect(editor.getAllByRole("textbox")).toHaveLength(4);
  expect(isTableElement(table) && table.table.rows).toBe(3);
  fireEvent.click(editor.getByRole("button", { name: "Confirm" }));

  const [updated] = app.scene.getNonDeletedElements();
  expect(isTableElement(updated)).toBe(true);
  if (!isTableElement(updated)) {
    return;
  }
  expect(updated).toMatchObject({ x: table.x, y: table.y, id: table.id });
  expect(updated.table).toEqual({
    rows: 2,
    columns: 2,
    cells: ["", "", "", longValue],
  });
  expect(updated.height).toBeGreaterThan(2 * TABLE_DEFAULT_CELL_HEIGHT);
  expect(
    getTableCellText(updated, app.renderEnvironment)[0].lines.join(""),
  ).toBe(longValue);
});

it("uses the table context menu and cancels draft deletions with Cancel", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  act(() => app.insertTable(2, 2));
  const [table] = app.scene.getNonDeletedElements();
  act(() => app.setOpenDialog({ name: "editTable", elementId: table.id }));
  const editor = within(screen.getByRole("dialog", { name: "Edit table" }));
  const clicked = editor.getByRole("textbox", { name: "Row 2, column 2" });
  expect(
    fireEvent.contextMenu(clicked, { button: 2, clientX: 180, clientY: 140 }),
  ).toBe(false);
  const firstMenu = await screen.findByRole("menu");
  fireEvent.keyDown(firstMenu, { key: "Escape" });
  expect(
    screen.getByRole("dialog", { name: "Edit table" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("menu")).toBeNull();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  fireEvent.contextMenu(clicked, { button: 2, clientX: 180, clientY: 140 });
  const menu = within(await screen.findByRole("menu"));
  const removeColumn = menu.getByRole("menuitem", { name: "Delete column 2" });
  fireEvent.pointerDown(removeColumn, { button: 0 });
  fireEvent.pointerUp(removeColumn, { button: 0 });
  fireEvent.click(removeColumn);
  expect(editor.getAllByRole("textbox")).toHaveLength(2);
  expect(
    editor.getByRole("button", { name: "Delete column 1" }),
  ).toBeDisabled();
  fireEvent.click(editor.getByRole("button", { name: "Cancel" }));
  const [unchanged] = app.scene.getNonDeletedElements();
  expect(isTableElement(unchanged) && unchanged.table.columns).toBe(2);
});

it("moves the table editor from the title without changing the table", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  act(() => app.insertTable(1, 1));
  const [table] = app.scene.getNonDeletedElements();
  act(() => app.setOpenDialog({ name: "editTable", elementId: table.id }));
  const editor = within(screen.getByRole("dialog", { name: "Edit table" }));
  const title = editor.getByRole("heading", { name: "Edit table" });
  const panel = title.closest<HTMLElement>(".Modal__content")!;
  vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(
    new DOMRect(100, 100, 400, 300),
  );
  fireEvent.pointerDown(title, {
    pointerId: 1,
    button: 0,
    clientX: 140,
    clientY: 120,
  });
  fireEvent.pointerMove(title, { pointerId: 1, clientX: 210, clientY: 150 });
  fireEvent.pointerUp(title, { pointerId: 1 });
  expect(panel.style.translate).toBe("70px 30px");
  expect(editor.getByRole("button", { name: "Delete row 1" })).toBeDisabled();
  expect(app.scene.getNonDeletedElements()[0]).toEqual(table);
});

it("uses the same content layout for hit-testing, SVG, and a smaller legacy table", () => {
  const value = "长列中有多行文字".repeat(22);
  const table = { rows: 2, columns: 2, cells: [value, "", "", "短"] };
  const { width, height } = getTableContentSize(table);
  const base = API.createElement({ type: "rectangle", width, height });
  if (base.type !== "rectangle") {
    throw new Error("Expected a rectangle");
  }
  const element = { ...base, table };
  expect(getTableCellIndex(element, width / 2 + 1, 20)).toBe(0);
  expect(getTableCellIndex(element, width - 1, height - 1)).toBe(3);
  const small = { ...element, width: width / 2, height: height / 2 };
  const laidOut = getTableCellText(small);
  expect(laidOut[0].lines.join("")).toBe(value);
  expect(laidOut[0].fontSize).toBe(TABLE_FONT_SIZE / 2);
  const outline = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "rect",
  );
  const svg = appendTableToSvg(outline, small, 1, "light");
  expect(svg.textContent).toBe(value + "短");
});

it("adds blank rows and columns after the selected cell without moving draft text", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  act(() => app.insertTable(2, 2));
  const [table] = app.scene.getNonDeletedElements();
  act(() => app.setOpenDialog({ name: "editTable", elementId: table.id }));
  const editor = within(screen.getByRole("dialog", { name: "Edit table" }));
  fireEvent.input(editor.getByRole("textbox", { name: "Row 2, column 2" }), {
    target: { value: "Existing cell" },
  });
  fireEvent.click(editor.getByRole("button", { name: "Add row below row 1" }));
  const target = editor.getByRole("textbox", { name: "Row 1, column 1" });
  fireEvent.contextMenu(target, { button: 2, clientX: 180, clientY: 140 });
  const menu = within(await screen.findByRole("menu"));
  fireEvent.click(
    menu.getByRole("menuitem", { name: "Add column to the right of column 1" }),
  );
  expect(editor.getAllByRole("textbox")).toHaveLength(9);
  expect(editor.getByRole("textbox", { name: "Row 3, column 3" })).toHaveValue(
    "Existing cell",
  );
  expect(editor.getByRole("textbox", { name: "Row 2, column 2" })).toHaveValue(
    "",
  );
  fireEvent.input(editor.getByRole("textbox", { name: "Row 2, column 2" }), {
    target: { value: "New cell" },
  });
  expect(isTableElement(table) && table.table.rows).toBe(2);
  fireEvent.click(editor.getByRole("button", { name: "Confirm" }));
  const [saved] = restoreElements(app.scene.getNonDeletedElements(), null);
  expect(isTableElement(saved) && saved.table).toEqual({
    rows: 3,
    columns: 3,
    cells: ["", "", "", "", "New cell", "", "", "", "Existing cell"],
  });
});

it("limits additions to the existing table dimension limit", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  act(() => app.insertTable(TABLE_MAX_DIMENSION, 1));
  const [table] = app.scene.getNonDeletedElements();
  act(() => app.setOpenDialog({ name: "editTable", elementId: table.id }));
  const editor = within(screen.getByRole("dialog", { name: "Edit table" }));
  expect(
    editor.getByRole("button", { name: "Add row below row 1" }),
  ).toBeDisabled();
  expect(
    editor.getByRole("button", { name: "Add column to the right of column 1" }),
  ).toBeEnabled();
  fireEvent.click(
    editor.getByRole("button", { name: "Add column to the right of column 1" }),
  );
  fireEvent.click(editor.getByRole("button", { name: "Cancel" }));
  const [unchanged] = app.scene.getNonDeletedElements();
  expect(isTableElement(unchanged) && unchanged.table.columns).toBe(1);
});
