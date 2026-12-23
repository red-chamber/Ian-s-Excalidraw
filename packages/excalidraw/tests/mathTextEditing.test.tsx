import { EditorView } from "@codemirror/view";
import { getFontString } from "@excalidraw/common";
import {
  getMathSpans,
  loadMathText,
  measureMathText,
} from "@excalidraw/element";

import { Excalidraw } from "../index";
import { exportScene } from "../scene/export";

import { Pointer, UI } from "./helpers/ui";
import { getTextEditor, updateTextEditor } from "./queries/dom";
import { act, fireEvent, render, screen, waitFor } from "./test-utils";

it("recognizes inline and display LaTeX while preserving escaped dollars and code", () => {
  const text = "设 $x^2$，\\$5，\x60$x$\x60\n$$\n\\frac{1}{2}\n$$";
  expect(getMathSpans(text)).toMatchObject([
    { latex: "x^2", display: false },
    { latex: "\\frac{1}{2}", display: true },
  ]);
});

it("wraps math as an indivisible text run and positions display math on its own row", async () => {
  await loadMathText();
  const font = getFontString({ fontSize: 20, fontFamily: 2 });
  const layout = measureMathText(
    "中文 $x^2$ 继续\n$$\\frac{1}{2}$$\n下一行",
    font,
    26,
    130,
  )!;
  expect(layout.lines[0].runs.some((run) => run.type === "math")).toBe(true);
  expect(layout.lines.filter((line) => line.display)).toHaveLength(1);
  expect(layout.height).toBeGreaterThan(52);
  expect(layout.text).toContain("$x^2$");
});

it("edits a native text element in place and exports formula glyphs as SVG paths", async () => {
  await render(<Excalidraw handleKeyboardGlobally={true} />);
  UI.clickTool("text");
  const mouse = new Pointer("mouse");
  mouse.clickAt(120, 140);
  const source = "函数 $K_i=\\overline{Q}$ 的定义\n$$K_i=次态$$";
  updateTextEditor(await getTextEditor(), source);
  const editor = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  const view = EditorView.findFromDOM(
    editor.closest<HTMLElement>(".cm-editor")!,
  )!;
  act(() => view.dispatch({ selection: { anchor: 0 } }));
  await waitFor(() => {
    expect(editor.querySelector("svg svg[viewBox] > path")).not.toBeNull();
    expect(
      [...editor.querySelectorAll("svg text")].map(
        (glyph) => glyph.textContent,
      ),
    ).toEqual(["次", "态"]);
  });
  const widget = editor.querySelector(".excalidraw-math-widget");
  if (widget) {
    fireEvent.pointerDown(widget);
    await waitFor(() => expect(editor.textContent).toMatch(/\$+/));
  }
  fireEvent.keyDown(editor, { key: "Escape" });

  await waitFor(() =>
    expect(window.h.app.scene.getNonDeletedElements()).toHaveLength(1),
  );
  const [element] = window.h.app.scene.getNonDeletedElements();
  expect(element).toMatchObject({ type: "text", originalText: source });
  expect(window.h.app.files).toEqual({});
  const svg = await exportScene({
    type: "svg",
    data: { elements: [element], files: {} },
    config: { canvasBackgroundColor: false },
  });
  expect(svg.querySelector("image")).toBeNull();
  expect(svg.querySelector("path")).not.toBeNull();
  expect(svg.textContent).toContain("函数");

  const overline = svg.querySelector("svg[viewBox] > path");
  expect(overline?.getAttribute("d")).toBeTruthy();
  expect(
    [...svg.querySelectorAll('text[font-size="884px"]')].map(
      (glyph) => glyph.textContent,
    ),
  ).toEqual(["次", "态"]);

  const { app } = window.h;
  const glyphFonts: [string, string][] = [];
  const createPath = vi.fn((path: string) => new app.ownerWindow.Path2D(path));
  const canvas = await exportScene({
    type: "canvas",
    data: { elements: [element], files: {} },
    config: {
      environment: {
        ...app.renderEnvironment,
        createPath,
        createCanvas: () => {
          const canvas = app.ownerDocument.createElement("canvas");
          const context = canvas.getContext("2d")!;
          const fillText = context.fillText.bind(context);
          context.fillText = (value, ...args) => {
            if (value === "次" || value === "态") {
              glyphFonts.push([value, context.font]);
            }
            fillText(value, ...args);
          };
          return canvas;
        },
      },
    },
  });
  expect(canvas.width).toBeGreaterThan(0);
  expect(canvas.height).toBeGreaterThan(0);
  expect(createPath).toHaveBeenCalledWith(overline!.getAttribute("d"));
  expect(glyphFonts).toEqual([
    ["次", expect.stringContaining("884px serif")],
    ["态", expect.stringContaining("884px serif")],
  ]);
});

it("expands typed mk and puts the caret between the dollars in both text editors", async () => {
  await render(<Excalidraw />);
  UI.clickTool("text");
  new Pointer("mouse").clickAt(120, 140);
  const textarea = await getTextEditor();
  updateTextEditor(textarea, "m");
  textarea.setSelectionRange(1, 1);
  const beforeInput = new window.InputEvent("beforeinput", {
    inputType: "insertText",
    data: "k",
    bubbles: true,
    cancelable: true,
  });
  expect(fireEvent(textarea, beforeInput)).toBe(false);
  expect(textarea).toHaveValue(" $$ ");
  expect(textarea.selectionStart).toBe(2);
  expect(textarea.selectionEnd).toBe(2);

  const heading = "# Heading m";
  updateTextEditor(textarea, heading);
  const editor = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  const view = EditorView.findFromDOM(
    editor.closest<HTMLElement>(".cm-editor")!,
  )!;
  const offset = heading.length;
  act(() => {
    const handled = view.state
      .facet(EditorView.inputHandler)
      .some((handle) =>
        handle(view, offset, offset, "k", () =>
          view.state.update({ changes: { from: offset, insert: "k" } }),
        ),
      );
    expect(handled).toBe(true);
  });
  expect(view.state.doc.toString()).toBe("# Heading  $$ ");
  expect(view.state.selection.main.anchor).toBe(offset + 1);
  expect(view.state.selection.main.empty).toBe(true);
});
