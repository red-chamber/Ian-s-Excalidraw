import { MIME_TYPES, sceneCoordsToViewportCoords } from "@excalidraw/common";

import type { FileId } from "@excalidraw/element/types";

import { Excalidraw } from "../index";

import { getEditableFormula } from "../data/formula";
import { renderFormula } from "../data/formulaRenderer";
import { serializeAsJSON } from "../data/json";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { fireEvent, GlobalTestState, render, screen } from "./test-utils";

const latex = "x^2";
const fileId = "formula-file" as FileId;
const fixture = async () => {
  const { dataURL, width, height } = await renderFormula(latex, true);
  const card = API.createElement({
    type: "rectangle",
    x: 80,
    y: 80,
    width: 240,
    height: 120,
    groupIds: ["card"],
    backgroundColor: "#f7fbff",
  });
  const image = {
    ...API.createElement({
      type: "image",
      x: 100,
      y: 100,
      width: width / 35,
      height: height / 35,
      fileId,
      groupIds: ["card"],
      status: "saved",
    }),
    customData: { obsidianCanvas: { latex, display: true }, extra: "kept" },
  };
  const secondImage = { ...image, id: "second-formula", x: 250 };
  return {
    image,
    secondImage,
    initialData: {
      elements: [card, image, secondImage],
      files: {
        [fileId]: { id: fileId, mimeType: MIME_TYPES.svg, dataURL, created: 0 },
      },
    },
  };
};

const rightClick = (sceneX: number, sceneY: number) => {
  const { x: clientX, y: clientY } = sceneCoordsToViewportCoords(
    { sceneX, sceneY },
    window.h.state,
  );
  fireEvent.contextMenu(GlobalTestState.interactiveCanvas, {
    button: 2,
    clientX,
    clientY,
  });
};

it("edits the formula under the pointer inside a grouped card, and can undo and redo", async () => {
  const { image, secondImage, initialData } = await fixture();
  await render(
    <Excalidraw initialData={initialData} handleKeyboardGlobally={true} />,
  );
  rightClick(image.x + image.width / 2, image.y + image.height / 2);
  fireEvent.click(screen.getByTestId("editFormula"));
  const source = screen.getByRole("textbox", { name: "LaTeX source" });
  expect(source).toHaveValue(latex);
  const save = screen.getByRole("button", { name: "Save formula" });
  expect(save).toBeDisabled();

  fireEvent.change(source, { target: { value: "\\frac{" } });
  expect(await screen.findByText(/Unable to render formula/)).toBeVisible();
  expect(save).toBeDisabled();

  const edited = "\\frac{x^2+1}{3}";
  fireEvent.change(source, { target: { value: edited } });
  expect(
    await screen.findByRole("img", { name: "Formula preview" }),
  ).toBeVisible();
  fireEvent.click(save);
  const { app } = window.h;
  const current = () =>
    getEditableFormula(app.scene.getNonDeletedElement(image.id))!;
  expect(screen.queryByRole("dialog", { name: "Edit formula" })).toBeNull();
  expect(current().latex).toBe(edited);
  expect(current().element).toMatchObject({
    id: image.id,
    x: image.x,
    y: image.y,
    groupIds: image.groupIds,
    customData: { extra: "kept" },
  });
  expect(current().fileId).not.toBe(fileId);
  expect(
    getEditableFormula(app.scene.getNonDeletedElement(secondImage.id))?.fileId,
  ).toBe(fileId);

  const exported = JSON.parse(
    serializeAsJSON(
      app.scene.getNonDeletedElements(),
      app.state,
      app.files,
      "local",
    ),
  );
  expect(exported.files[current().fileId].dataURL).toMatch(
    /^data:image\/svg\+xml;base64,/,
  );
  expect(
    exported.elements.find(({ id }: { id: string }) => id === image.id)
      .customData.obsidianCanvas.latex,
  ).toBe(edited);

  Keyboard.undo();
  expect(current().latex).toBe(latex);
  expect(current().fileId).toBe(fileId);
  Keyboard.redo();
  expect(current().latex).toBe(edited);
});

it("keeps the original formula after cancel and offers no editor on the card background", async () => {
  const { image, initialData } = await fixture();
  await render(<Excalidraw initialData={initialData} />);
  rightClick(90, 160);
  expect(screen.queryByTestId("editFormula")).toBeNull();

  rightClick(image.x + image.width / 2, image.y + image.height / 2);
  fireEvent.click(screen.getByTestId("editFormula"));
  fireEvent.change(screen.getByRole("textbox", { name: "LaTeX source" }), {
    target: { value: "y^3" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(
    getEditableFormula(window.h.app.scene.getNonDeletedElement(image.id))
      ?.latex,
  ).toBe(latex);
});
