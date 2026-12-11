import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import {
  isNonDeletedElement,
  isTextElement,
  loadMathText,
} from "@excalidraw/element";

import { restoreElements } from "../data/restore";
import { Excalidraw } from "../index";
import { exportScene } from "../scene/export";

import { API } from "./helpers/api";
import { Pointer } from "./helpers/ui";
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
