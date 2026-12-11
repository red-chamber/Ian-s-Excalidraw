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
import { fireEvent, render, screen, waitFor } from "./test-utils";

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
  const source = "函数 $f(x)=x^2$ 的定义\n$$\\frac{1}{2}$$";
  updateTextEditor(await getTextEditor(), source);
  const editor = await screen.findByRole("textbox", {
    name: "Text with LaTeX formulas",
  });
  await waitFor(() => expect(editor.querySelector("svg path")).not.toBeNull());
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

  const canvas = await exportScene({
    type: "canvas",
    data: { elements: [element], files: {} },
  });
  expect(canvas.width).toBeGreaterThan(0);
  expect(canvas.height).toBeGreaterThan(0);
});
