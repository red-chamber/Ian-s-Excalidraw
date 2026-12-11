import { localFontFamily, getFontFamilyString } from "@excalidraw/common";
import { loadMathText } from "@excalidraw/element";
import { exportScene } from "@excalidraw/excalidraw/scene/export";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@excalidraw/excalidraw/tests/test-utils";

import ExcalidrawApp from "../App";
import { STORAGE_KEYS } from "../app_constants";
import { listSystemFonts } from "../data/systemFonts";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(STORAGE_KEYS.LOCAL_STORAGE_TEXT_FONT);
});

it("lists families without reading font files and removes repeated font faces", async () => {
  const browserFontAccess = vi.fn(async () => [
    { family: "Arial" },
    { family: "arial" },
    { family: "Consolas" },
    { family: "@Arial" },
  ]);
  const view = Object.create(window, {
    queryLocalFonts: { value: browserFontAccess },
  });
  expect(await listSystemFonts(view)).toEqual(["Arial", "Consolas"]);
  expect(browserFontAccess).toHaveBeenCalledTimes(1);
  expect(
    getFontFamilyString({ fontFamily: localFontFamily('Example "name"') }),
  ).toContain('"Example \\22 name\\22 "');
});

it("applies the chosen system font to existing and incoming text, but keeps MathJax glyph paths", async () => {
  await loadMathText();
  const invoke = vi.fn(async () => ["Arial", "Microsoft YaHei", "Arial"]);
  vi.stubGlobal("__TAURI__", { core: { invoke } });
  await render(<ExcalidrawApp />);
  const text = API.createElement({
    type: "text",
    text: "Case $x=\\text{test}$",
  });
  API.setElements([text]);
  const before = await exportScene({
    type: "svg",
    data: { elements: [text], files: {} },
  });
  const formulaPaths = (svg: SVGElement) =>
    [...svg.querySelectorAll("path")].map((path) => path.getAttribute("d"));
  expect(formulaPaths(before).length).toBeGreaterThan(0);

  API.setAppState({ openMenu: "canvas" });
  fireEvent.click(await screen.findByText("Global text font"));
  fireEvent.click(
    await screen.findByRole("button", { name: "List installed fonts" }),
  );
  expect(
    await screen.findByRole("option", { name: "Arial" }),
  ).toBeInTheDocument();
  expect(invoke).toHaveBeenCalledWith("list_system_fonts");
  fireEvent.change(screen.getByRole("combobox", { name: "Font family" }), {
    target: { value: localFontFamily("Arial") },
  });
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  const { app } = window.h;
  await waitFor(() => {
    expect(app.scene.getNonDeletedElement(text.id)).toMatchObject({
      fontFamily: localFontFamily("Arial"),
      originalText: text.originalText,
    });
  });
  expect(app.state.currentItemFontFamily).toBe(localFontFamily("Arial"));
  expect(localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_TEXT_FONT)).toBe(
    localFontFamily("Arial"),
  );

  const after = await exportScene({
    type: "svg",
    data: { elements: app.scene.getNonDeletedElements(), files: {} },
  });
  expect(after.querySelector("text")?.getAttribute("font-family")).toContain(
    '"Arial"',
  );
  expect(formulaPaths(after)).toEqual(formulaPaths(before));

  const incoming = API.createElement({
    type: "text",
    text: "Another text",
    fontFamily: 3,
  });
  API.updateScene({ elements: [incoming] });
  expect(app.scene.getNonDeletedElement(incoming.id)).toMatchObject({
    fontFamily: localFontFamily("Arial"),
  });
});
