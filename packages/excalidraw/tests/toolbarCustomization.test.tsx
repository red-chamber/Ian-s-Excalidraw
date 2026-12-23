import { Excalidraw } from "../index";

import {
  cleanAppStateForExport,
  clearAppStateForLocalStorage,
} from "../appState";
import { restoreAppState } from "../data/restore";
import { CUSTOMIZABLE_TOOLBAR_TOOLS } from "../toolbarPreferences";

import { Keyboard, Pointer } from "./helpers/ui";
import { fireEvent, render, screen, within } from "./test-utils";

const toggleMoreTools = () => fireEvent.click(screen.getByTitle("More tools"));

const customize = () => {
  toggleMoreTools();
  fireEvent.click(screen.getByText("Customize toolbar"));
  return within(screen.getByRole("dialog", { name: "Customize toolbar" }));
};

it("omits removed tools and keeps pointer selection and keyboard history", async () => {
  await render(
    <Excalidraw
      handleKeyboardGlobally
      UIOptions={{ essentialShortcutsOnly: true, shapeTextOnly: true }}
    />,
  );
  const removed = [
    "hand",
    "selection",
    "bucketfill",
    "stickynote",
    "embeddable",
    "autoshape",
    "laser",
  ];
  const expectRemoved = () => {
    for (const tool of removed) {
      expect(screen.queryByTestId(`toolbar-${tool}`)).toBeNull();
    }
  };
  expectRemoved();
  toggleMoreTools();
  expectRemoved();
  toggleMoreTools();
  expect(screen.queryByTestId("button-undo")).toBeNull();
  expect(screen.queryByTestId("button-redo")).toBeNull();

  fireEvent.click(screen.getByTestId("toolbar-rectangle"));
  const mouse = new Pointer("mouse");
  mouse.downAt(50, 60);
  mouse.move(120, 90);
  mouse.up();
  const { app } = window.h;
  const [rectangle] = app.scene.getNonDeletedElements().filter(
    (element) => element.type === "rectangle",
  );
  expect(rectangle).toBeDefined();
  expect(app.state.activeTool.type).toBe("selection");
  mouse.clickAt(250, 200);
  mouse.clickAt(50, 90);
  expect(app.state.selectedElementIds[rectangle.id]).toBe(true);

  Keyboard.keyPress("Delete");
  expect(app.scene.getNonDeletedElement(rectangle.id)).toBeNull();
  Keyboard.undo();
  expect(app.scene.getNonDeletedElement(rectangle.id)).not.toBeNull();
  Keyboard.withModifierKeys({ ctrl: true }, () => Keyboard.keyPress("y"));
  expect(app.scene.getNonDeletedElement(rectangle.id)).toBeNull();
});

it("moves a drawing tool to More tools, keeps it usable, and moves it back", async () => {
  await render(<Excalidraw />);
  const dialog = customize();
  const rectangle = dialog.getByRole("checkbox", { name: "Rectangle" });

  fireEvent.click(rectangle);
  fireEvent.click(dialog.getByRole("button", { name: "Done" }));
  expect(screen.queryByTestId("toolbar-rectangle")).toBeNull();

  toggleMoreTools();
  fireEvent.click(screen.getByTestId("toolbar-rectangle"));
  expect(window.h.state.activeTool.type).toBe("rectangle");
  const mouse = new Pointer("mouse");
  mouse.downAt(100, 100);
  mouse.moveTo(200, 200);
  mouse.upAt(200, 200);
  expect(window.h.app.scene.getNonDeletedElements()).toEqual([
    expect.objectContaining({ type: "rectangle" }),
  ]);

  const reopened = customize();
  const checkbox = reopened.getByRole("checkbox", { name: "Rectangle" });
  expect(checkbox).toBeChecked();
  fireEvent.click(checkbox);
  fireEvent.click(reopened.getByRole("button", { name: "Done" }));
  expect(screen.getByTestId("toolbar-rectangle")).toBeInTheDocument();
  toggleMoreTools();
  expect(
    within(screen.getByRole("menu")).queryByTestId("toolbar-rectangle"),
  ).toBeNull();
});

it("keeps More tools reachable even when all customizable tools are moved", async () => {
  await render(
    <Excalidraw
      initialData={{
        appState: { toolbarHiddenTools: CUSTOMIZABLE_TOOLBAR_TOOLS },
      }}
    />,
  );
  expect(screen.queryByTestId("toolbar-hand")).toBeNull();
  expect(screen.queryByTestId("toolbar-selection")).toBeNull();
  expect(
    customize().getByRole("checkbox", { name: "Rectangle" }),
  ).toBeChecked();
});

it("places tools that originally lived in More tools on the main toolbar", async () => {
  await render(<Excalidraw aiEnabled={false} />);
  const dialog = customize();
  const tools = [
    ["image", "Insert image"],
    ["frame", "Frame tool"],
    ["mermaid", "Mermaid to Excalidraw"],
  ];
  for (const [, name] of tools) {
    const checkbox = dialog.getByRole("checkbox", { name });
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
  }
  fireEvent.click(dialog.getByRole("button", { name: "Done" }));

  toggleMoreTools();
  const menu = within(screen.getByRole("menu"));
  for (const [tool] of tools) {
    expect(screen.getByTestId(`toolbar-${tool}`)).toBeInTheDocument();
    expect(menu.queryByTestId(`toolbar-${tool}`)).toBeNull();
  }
  toggleMoreTools();
  fireEvent.click(screen.getByTestId("toolbar-frame"));
  expect(window.h.state.activeTool.type).toBe("frame");
  fireEvent.click(screen.getByTestId("toolbar-mermaid"));
  expect(window.h.state.openDialog).toEqual({ name: "ttd", tab: "mermaid" });
});

it("moves only the chosen tool out of a mobile group", async () => {
  await render(<Excalidraw UIOptions={{ getFormFactor: () => "phone" }} />);
  const dialog = customize();
  fireEvent.click(dialog.getByRole("checkbox", { name: "Rectangle" }));
  fireEvent.click(dialog.getByRole("button", { name: "Done" }));

  fireEvent.click(screen.getByTestId("toolbar-diamond"));
  expect(window.h.state.activeTool.type).toBe("diamond");
  expect(screen.queryByTestId("toolbar-rectangle")).toBeNull();

  toggleMoreTools();
  const menu = within(screen.getByRole("menu"));
  fireEvent.click(menu.getByTestId("toolbar-rectangle"));
  expect(window.h.state.activeTool.type).toBe("rectangle");
});

it("restores the saved toolbar preference without including it in drawing exports", () => {
  const browserState = clearAppStateForLocalStorage({
    toolbarHiddenTools: ["image", "text"],
    toolbarPinnedTools: ["frame", "mermaid"],
  });
  expect(restoreAppState(null, browserState).toolbarHiddenTools).toEqual([
    "text",
    "image",
  ]);
  expect(cleanAppStateForExport(browserState)).not.toHaveProperty(
    "toolbarHiddenTools",
  );
  expect(restoreAppState(null, browserState).toolbarPinnedTools).toEqual([
    "frame",
    "mermaid",
  ]);
  expect(cleanAppStateForExport(browserState)).not.toHaveProperty(
    "toolbarPinnedTools",
  );
  expect(restoreAppState(null, null).toolbarHiddenTools).toEqual([]);
  expect(
    restoreAppState(
      JSON.parse('{"toolbarHiddenTools":["hand","unknown","hand",42]}'),
      null,
    ).toolbarHiddenTools,
  ).toEqual([]);
});
