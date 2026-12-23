import { redo, undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { CaptureUpdateAction } from "@excalidraw/history";
import {
  getBoundTextElement,
  isNonDeletedElement,
  isTextElement,
  loadMathText,
} from "@excalidraw/element";

import {
  clearAppStateForLocalStorage,
  cleanAppStateForExport,
} from "../appState";
import { restoreAppState, restoreElements } from "../data/restore";
import { Excalidraw } from "../index";
import { exportScene } from "../scene/export";
import {
  rememberTextFormat,
  restoreTextFormatLibrary,
  type TextFormatPreset,
} from "../textFormatLibrary";

import { API } from "./helpers/api";
import { Pointer, UI } from "./helpers/ui";
import { getTextEditor, updateTextEditor } from "./queries/dom";
import { act, fireEvent, render, screen, waitFor, within } from "./test-utils";

beforeEach(() => {
  // jsdom omits the geometry API CodeMirror uses on focused selections.
  const range = window.Range.prototype;
  const missing = {
    getClientRects: () => [],
    getBoundingClientRect: () => new DOMRect(),
  };
  const mocked = Object.entries(missing).filter(([name]) => !(name in range));
  for (const [name, value] of mocked) {
    Object.defineProperty(range, name, { configurable: true, value });
  }
  return () => {
    for (const [name] of mocked) {
      Reflect.deleteProperty(range, name);
    }
  };
});

it("preserves the selected text and its styles when wrapping it in dollars", async () => {
  await render(<Excalidraw UIOptions={{ essentialShortcutsOnly: true }} />);
  UI.clickTool("text");
  new Pointer("mouse").clickAt(120, 140);
  const textarea = await getTextEditor();
  const source = "left x^2 right";
  const getText = () =>
    window.h.app.scene.getNonDeletedElements().find(isTextElement);
  updateTextEditor(textarea, source);
  textarea.setSelectionRange(5, 8, "backward");
  expect(fireEvent.keyDown(textarea, { key: "b", ctrlKey: true })).toBe(false);

  const editor = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  const view = EditorView.findFromDOM(
    editor.closest<HTMLElement>(".cm-editor")!,
  )!;
  expect(view.state.selection.main).toMatchObject({ anchor: 8, head: 5 });
  await act(async () => {
    expect(fireEvent.keyDown(editor, { key: "i", ctrlKey: true })).toBe(false);
  });
  const style = { from: 5, to: 8, bold: true, italic: true };
  expect(getText()?.textStyles).toEqual([style]);
  await act(async () => {
    expect(fireEvent.keyDown(editor, { key: "$", shiftKey: true })).toBe(false);
  });
  expect(view.state.selection.main).toMatchObject({ anchor: 9, head: 6 });
  expect(getText()).toMatchObject({
    originalText: "left $x^2$ right",
    textStyles: [{ ...style, from: 6, to: 9 }],
  });

  await act(async () => {
    undo(view);
  });
  expect(getText()).toMatchObject({ originalText: source, textStyles: [style] });
  await act(async () => {
    fireEvent.keyDown(editor, { key: "b", ctrlKey: true });
  });
  expect(getText()?.textStyles).toEqual([{ from: 5, to: 8, italic: true }]);
});

it("can undo and redo the wrap that activates the formula editor", async () => {
  await render(<Excalidraw UIOptions={{ essentialShortcutsOnly: true }} />);
  UI.clickTool("text");
  new Pointer("mouse").clickAt(120, 140);
  const textarea = await getTextEditor();
  updateTextEditor(textarea, "x+1");
  textarea.setSelectionRange(0, 0);
  expect(fireEvent.keyDown(textarea, { key: "$" })).toBe(true);
  textarea.setSelectionRange(0, 3);
  expect(fireEvent.keyDown(textarea, { key: "$", isComposing: true })).toBe(
    true,
  );
  expect(textarea).toHaveValue("x+1");
  expect(fireEvent.keyDown(textarea, { key: "$", shiftKey: true })).toBe(false);
  expect(textarea).toHaveValue("$x+1$");

  const editor = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  const view = EditorView.findFromDOM(
    editor.closest<HTMLElement>(".cm-editor")!,
  )!;
  expect(view.state.selection.main).toMatchObject({ anchor: 1, head: 4 });
  await act(async () => {
    expect(undo(view)).toBe(true);
  });
  expect(view.state.doc.toString()).toBe("x+1");
  expect(view.state.selection.main).toMatchObject({ anchor: 0, head: 3 });
  await act(async () => {
    expect(redo(view)).toBe(true);
  });
  expect(view.state.doc.toString()).toBe("$x+1$");
});

it("formats a selection from the custom text menu and exports the styles after restoring the scene", async () => {
  await loadMathText();
  await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }} />,
  );
  const { app } = window.h;
  const card = API.createElement({
    type: "rectangle",
    x: 80,
    y: 80,
    width: 450,
    height: 130,
  });
  API.setElements([card]);
  act(() => app.text.ensureShapeTextBox(card));
  const label = app.scene.getNonDeletedElements().find(isTextElement)!;
  const mouse = new Pointer("mouse");
  mouse.clickAt(81, 100);
  mouse.doubleClickAt(180, 110);
  const textarea = await getTextEditor();
  updateTextEditor(textarea, "局部字号  正文 $x^2$");
  const editor = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  const view = EditorView.findFromDOM(
    editor.closest<HTMLElement>(".cm-editor")!,
  )!;
  act(() => {
    view.focus();
    view.dispatch({ selection: { anchor: 0, head: 4 } });
  });
  expect(editor).toHaveFocus();
  expect(fireEvent.contextMenu(editor, { clientX: 150, clientY: 130 })).toBe(
    false,
  );

  const panel = screen.getByRole("group", { name: "Text formatting" });
  const menu = within(panel);
  const size = menu.getByRole<HTMLInputElement>("spinbutton", {
    name: "Font size (px)",
  });
  fireEvent.pointerDown(size, { button: 0 });
  expect(fireEvent.mouseDown(size, { button: 0 })).toBe(true);
  // A real mouse press moves focus before the click is dispatched. Some
  // engines report no focused control during the editor's blur event.
  await act(async () => editor.blur());
  expect(panel).toBeInTheDocument();
  act(() => size.focus());
  fireEvent.pointerUp(size, { button: 0 });
  fireEvent.mouseUp(size, { button: 0 });
  fireEvent.click(size);
  expect(size).toHaveFocus();
  expect(app.state.editingTextElement?.id).toBe(label.id);
  fireEvent.change(size, {
    target: { value: "32" },
  });
  fireEvent.click(menu.getByRole("button", { name: "Bold" }));
  fireEvent.click(menu.getByRole("button", { name: "Italic" }));
  fireEvent.click(menu.getByRole("button", { name: "#1971C2" }));
  const getText = () => app.scene.getNonDeletedElement(label.id);
  const style = {
    from: 0,
    to: 4,
    fontSize: 32,
    bold: true,
    italic: true,
    color: "#1971c2",
  };
  await waitFor(() => expect(getText()).toMatchObject({ textStyles: [style] }));
  expect(
    [...editor.querySelectorAll("span")].map((span) => ({
      text: span.textContent,
      size: span.style.fontSize,
    })),
  ).toContainEqual({ text: "局部字号", size: "32px" });
  expect(app.state.editingTextElement?.id).toBe(label.id);

  fireEvent.keyDown(editor, { key: "Escape" });
  expect(screen.queryByRole("group", { name: "Text formatting" })).toBeNull();
  act(() => view.dispatch({ changes: { from: 0, insert: "前缀 " } }));
  await waitFor(() =>
    expect(getText()).toMatchObject({
      textStyles: [{ ...style, from: 3, to: 7 }],
    }),
  );
  act(() => undo(view));
  await waitFor(() =>
    expect(getText()).toMatchObject({
      originalText: "局部字号  正文 $x^2$",
      textStyles: [style],
    }),
  );
  fireEvent.keyDown(editor, { key: "Escape" });
  expect(app.state.editingTextElement).toBeNull();

  const restored = restoreElements(
    app.scene.getElementsIncludingDeleted(),
    null,
    { repairBindings: true },
  );
  expect(restored.find((element) => element.id === label.id)).toMatchObject({
    textStyles: [style],
  });
  const svg = await exportScene({
    type: "svg",
    data: { elements: restored.filter(isNonDeletedElement), files: {} },
    config: { colorLibrary: app.state.colorLibrary },
  });
  const formatted = svg.querySelector('text[font-weight="bold"]')!;
  expect(formatted).toHaveTextContent("局部字号");
  expect(formatted).toHaveAttribute("font-size", "32px");
  expect(formatted).toHaveAttribute("font-style", "italic");
  expect(formatted).toHaveAttribute("fill", "#1971c2");
  const clip = svg.querySelector(
    `g[clip-path="url(#shape-text-clip-${label.id})"]`,
  )!;
  expect(clip.querySelector('text[fill="#000000"]')).toHaveTextContent("正文");
  expect(clip.querySelector("path")).not.toBeNull();

  const saved = clearAppStateForLocalStorage(app.state);
  expect(restoreAppState(saved, null)).toMatchObject({
    currentItemShapeTextColor: style.color,
    currentItemFontSize: 32,
  });
  expect(cleanAppStateForExport(app.state)).not.toHaveProperty(
    "currentItemShapeTextColor",
  );
  const next = API.createElement({
    type: "rectangle",
    x: 80,
    y: 240,
    width: 300,
    height: 150,
  });
  API.setElements([...app.scene.getElementsIncludingDeleted(), next]);
  act(() => app.text.ensureShapeTextBox(next));
  expect(
    getBoundTextElement(next, app.scene.getNonDeletedElementsMap()),
  ).toMatchObject({
    strokeColor: style.color,
    fontSize: 32,
  });

  const palette = app.state.colorLibrary!;
  const svgWithoutSwatch = await exportScene({
    type: "svg",
    data: { elements: restored.filter(isNonDeletedElement), files: {} },
    config: {
      colorLibrary: {
        colors: palette.colors.filter((color) => color !== style.color),
        removed: [style.color],
      },
    },
  });
  expect(
    svgWithoutSwatch.querySelector('text[font-weight="bold"]'),
  ).toHaveAttribute("fill", "transparent");
});

it("copies the leading style of a mixed selection and pastes only into the target selection", async () => {
  await loadMathText();
  await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true, libraryColorsOnly: true }} />,
  );
  const { app } = window.h;
  const card = API.createElement({
    type: "rectangle",
    x: 80,
    y: 80,
    width: 420,
    height: 120,
  });
  API.setElements([card]);
  act(() => app.text.ensureShapeTextBox(card));
  const label = app.scene.getNonDeletedElements().find(isTextElement)!;
  const mouse = new Pointer("mouse");
  mouse.clickAt(81, 100);
  mouse.doubleClickAt(170, 110);
  const source = "Source Target Tail $x$";
  updateTextEditor(await getTextEditor(), source);
  const editor = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  const view = EditorView.findFromDOM(
    editor.closest<HTMLElement>(".cm-editor")!,
  )!;
  const openMenu = (from: number, to: number) => {
    act(() => {
      view.focus();
      view.dispatch({ selection: { anchor: from, head: to } });
    });
    fireEvent.contextMenu(editor);
    return within(screen.getByRole("group", { name: "Text formatting" }));
  };
  let menu = openMenu(0, 6);
  expect(menu.getByRole("button", { name: "Paste formatting" })).toBeDisabled();
  await act(async () => {
    fireEvent.change(menu.getByRole("spinbutton", { name: "Font size (px)" }), {
      target: { value: "32" },
    });
    fireEvent.click(menu.getByRole("button", { name: "Bold" }));
    fireEvent.click(menu.getByRole("button", { name: "#1971C2" }));
  });

  menu = openMenu(7, 18);
  await act(async () => {
    fireEvent.click(menu.getByRole("button", { name: "Italic" }));
    fireEvent.click(menu.getByRole("button", { name: "#E03131" }));
  });
  const { currentItemShapeTextColor } = app.state;
  expect(currentItemShapeTextColor).toBe("#e03131");
  const copy = openMenu(0, 13).getByRole("button", { name: "Copy formatting" });
  fireEvent.pointerDown(copy, { button: 0 });
  fireEvent.mouseDown(copy, { button: 0 });
  await act(async () => copy.focus());
  fireEvent.click(copy);
  expect(editor).toHaveFocus();
  expect(view.state.selection.main).toMatchObject({ from: 0, to: 13 });
  const preset = { fontSize: 32, bold: true, italic: false, color: "#1971c2" };
  expect(app.state.textFormatLibrary).toEqual([preset]);

  const paste = openMenu(7, 13).getByRole("button", {
    name: "Paste formatting",
  });
  await act(async () => fireEvent.click(paste));
  const applied = {
    fontSize: preset.fontSize,
    bold: preset.bold,
    color: preset.color,
  };
  const pasted = app.scene.getElement<typeof label>(label.id)!;
  expect(pasted.originalText).toBe(source);
  expect(pasted.textStyles).toEqual([
    { from: 0, to: 6, ...applied },
    { from: 7, to: 13, ...applied },
    { from: 13, to: 18, italic: true, color: currentItemShapeTextColor },
  ]);
  expect(view.state.selection.main).toMatchObject({ from: 7, to: 13 });
  expect(app.state.currentItemShapeTextColor).toBe(currentItemShapeTextColor);
  await act(async () => undo(view));
  expect(app.scene.getElement<typeof label>(label.id)?.textStyles).toEqual([
    { from: 0, to: 6, ...applied },
    { from: 7, to: 18, italic: true, color: currentItemShapeTextColor },
  ]);
});

it("moves and deletes text formats in the library and persists their order locally", async () => {
  const base = { fontSize: 20, bold: false, italic: false, color: "#000000" };
  const styled = { ...base, fontSize: 26, italic: true };
  const { container } = await render(
    <Excalidraw
      UIOptions={{ shapeTextOnly: true }}
      initialData={{ appState: { textFormatLibrary: [base, styled] } }}
    />,
  );
  const { app } = window.h;
  fireEvent.click(container.querySelector(".default-sidebar-trigger")!);
  const panel = within(
    await screen.findByRole("region", { name: "Text formats" }),
  );
  const [first, second] = panel.getAllByRole("listitem");
  const handle = within(second).getByRole("button", { name: /^Move format/ });
  const dataTransfer = { setData: vi.fn() };
  fireEvent.dragStart(handle, { dataTransfer });
  fireEvent.dragOver(first, { dataTransfer });
  expect(first).toHaveAttribute("data-drop-target", "true");
  fireEvent.drop(first, { dataTransfer });
  expect(app.state.textFormatLibrary).toEqual([styled, base]);
  expect(second).toHaveAttribute("aria-current", "true");

  fireEvent.keyDown(handle, { key: "ArrowDown" });
  expect(app.state.textFormatLibrary).toEqual([base, styled]);
  fireEvent.click(panel.getByRole("button", { name: "Delete format 1" }));
  expect(app.state.textFormatLibrary).toEqual([styled]);
  expect(
    restoreAppState(clearAppStateForLocalStorage(app.state), null)
      .textFormatLibrary,
  ).toEqual([styled]);
  expect(cleanAppStateForExport(app.state)).not.toHaveProperty(
    "textFormatLibrary",
  );

  act(() => app.api.resetScene());
  expect(app.state.textFormatLibrary).toEqual([styled]);
  fireEvent.click(container.querySelector(".default-sidebar-trigger")!);
  fireEvent.click(
    await screen.findByRole("button", { name: "Delete format 1" }),
  );
  expect(app.state.textFormatLibrary).toEqual([]);
});

it("keeps the seven most recent distinct formats and moves duplicates to the top", () => {
  const formats = Array.from({ length: 8 }, (_, index) => ({
    fontSize: 20 + index,
    bold: false,
    italic: true,
    color: "#000000",
  }));
  const library = formats.reduce<readonly TextFormatPreset[]>(
    rememberTextFormat,
    [],
  );
  expect(library).toEqual(formats.slice(1).reverse());
  const duplicate = { ...formats[2], color: "#000" };
  const reordered = rememberTextFormat(library, duplicate);
  expect(reordered).toEqual([
    formats[2],
    ...library.filter((preset) => preset.fontSize !== duplicate.fontSize),
  ]);
  expect(restoreTextFormatLibrary([null, ...reordered, duplicate])).toEqual(
    reordered,
  );
});

it("replaces the native textarea menu even before the formatted editor has loaded", async () => {
  await render(
    <>
      <Excalidraw UIOptions={{ shapeTextOnly: true }} />
      <button type="button">Outside editor</button>
    </>,
  );
  const { app } = window.h;
  const card = API.createElement({
    type: "rectangle",
    x: 80,
    y: 80,
    width: 320,
    height: 120,
  });
  API.setElements([card]);
  act(() => app.text.ensureShapeTextBox(card));
  const mouse = new Pointer("mouse");
  mouse.clickAt(81, 100);
  mouse.doubleClickAt(170, 110);
  const textarea = await getTextEditor();
  updateTextEditor(textarea, "Plain words");
  textarea.setSelectionRange(0, 0);
  expect(fireEvent.contextMenu(textarea)).toBe(false);
  fireEvent.click(
    within(screen.getByRole("group", { name: "Text formatting" })).getByRole(
      "button",
      { name: "Select all" },
    ),
  );
  expect(textarea.selectionEnd).toBe("Plain words".length);
  textarea.setSelectionRange(0, 5);
  fireEvent.contextMenu(textarea);
  const panel = screen.getByRole("group", { name: "Text formatting" });
  fireEvent.pointerDown(panel, { button: 0 });
  if (fireEvent.mouseDown(panel, { button: 0 })) {
    act(() => textarea.blur());
  }
  fireEvent.pointerUp(panel, { button: 0 });
  fireEvent.mouseUp(panel, { button: 0 });
  fireEvent.click(panel);
  expect(panel).toBeInTheDocument();

  const bold = within(panel).getByRole("button", { name: "Bold" });
  fireEvent.pointerDown(bold, { button: 0 });
  fireEvent.mouseDown(bold, { button: 0 });
  act(() => bold.focus());
  fireEvent.pointerUp(bold, { button: 0 });
  fireEvent.mouseUp(bold, { button: 0 });
  fireEvent.click(bold);
  expect(bold).toHaveAttribute("aria-pressed", "true");
  expect(panel).toBeInTheDocument();
  const editor = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  expect(
    [...editor.querySelectorAll("span")].map((span) => ({
      text: span.textContent,
      weight: span.style.fontWeight,
    })),
  ).toContainEqual({ text: "Plain", weight: "bold" });
  expect(
    app.scene.getNonDeletedElements().find(isTextElement)?.textStyles,
  ).toEqual([{ from: 0, to: 5, bold: true }]);

  const outside = screen.getByRole("button", { name: "Outside editor" });
  await act(async () => outside.focus());
  expect(panel).not.toBeInTheDocument();
  expect(app.state.editingTextElement).toBeNull();
});

it("keeps one card text editor through viewport changes and removes both editing layers when the edit is cleared", async () => {
  await loadMathText();
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const card = API.createElement({
    type: "rectangle",
    x: 80,
    y: 120,
    width: 320,
    height: 120,
  });
  API.setElements([card]);
  const mouse = new Pointer("mouse");
  mouse.doubleClickAt(180, 160);
  const textarea = await getTextEditor();
  const source = "正文 $x^2$";
  updateTextEditor(textarea, source);
  const content = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  const overlay = content.closest<HTMLElement>(".excalidraw-math-editor")!;
  const label = app.scene.getNonDeletedElements().find(isTextElement)!;
  const transform = overlay.style.transform;

  act(() => {
    app.syncActionResult({
      appState: { scrollX: app.state.scrollX + 100 },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  });
  expect(app.state.editingTextElement?.id).toBe(label.id);
  expect(overlay.style.transform).not.toBe(transform);
  expect(overlay.style.transform).toBe(textarea.style.transform);
  expect(textarea.style.visibility).toBe("hidden");

  await act(async () => {
    app.updateScene({ appState: { editingTextElement: null } });
  });
  expect(overlay).not.toBeInTheDocument();
  expect(textarea).not.toBeInTheDocument();
  expect(app.scene.getNonDeletedElements()).toHaveLength(2);
  expect(app.scene.getNonDeletedElement(label.id)).toMatchObject({
    originalText: source,
    containerId: card.id,
  });
});

it("reuses the editor for repeat requests and closes it before opening another card's text", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const first = API.createElement({
    type: "rectangle",
    x: 80,
    y: 100,
    width: 240,
    height: 100,
  });
  const second = API.createElement({
    type: "rectangle",
    x: 80,
    y: 280,
    width: 240,
    height: 100,
  });
  API.setElements([first, second]);
  const edit = (card: typeof first) => {
    const label = app.text.ensureShapeTextBox(card)!;
    app.text.startTextEditing({
      sceneX: label.x,
      sceneY: label.y,
      textElement: label,
    });
  };

  act(() => edit(first));
  const firstEditor = await getTextEditor();
  updateTextEditor(firstEditor, "第一张卡片");
  act(() => edit(first));
  expect(await getTextEditor()).toBe(firstEditor);
  expect(firstEditor.parentElement?.querySelectorAll("textarea")).toHaveLength(
    1,
  );

  act(() => edit(second));
  const secondEditor = await getTextEditor();
  expect(firstEditor).not.toBeInTheDocument();
  expect(secondEditor).not.toBe(firstEditor);
  expect(secondEditor).toHaveValue("");
  expect(app.state.editingTextElement?.containerId).toBe(second.id);
  expect(
    getBoundTextElement(first, app.scene.getNonDeletedElementsMap()),
  ).toMatchObject({ originalText: "第一张卡片" });
});
