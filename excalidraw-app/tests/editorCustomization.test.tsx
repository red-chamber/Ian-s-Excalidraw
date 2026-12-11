import { KEYS } from "@excalidraw/common";
import {
  actionToggleGridMode,
  actionToggleGridSnap,
  actionToggleObjectsSnapMode,
} from "@excalidraw/excalidraw/actions/index";
import { createPasteEvent } from "@excalidraw/excalidraw/clipboard";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import {
  act,
  fireEvent,
  GlobalTestState,
  render,
  screen,
  waitFor,
} from "@excalidraw/excalidraw/tests/test-utils";

import ExcalidrawApp from "../App";

it("zooms with plain and Ctrl-modified wheel input by default", async () => {
  await render(<ExcalidrawApp />);
  API.setAppState({ inputDevice: "auto" });
  const { app } = window.h;
  const canvas = GlobalTestState.interactiveCanvas;
  const initialZoom = app.state.zoom.value;

  fireEvent.wheel(canvas, { deltaY: -100 });
  const zoomedIn = app.state.zoom.value;
  expect(zoomedIn).toBeGreaterThan(initialZoom);

  fireEvent.wheel(canvas, { deltaY: 100, ctrlKey: true });
  expect(app.state.zoom.value).toBeLessThan(zoomedIn);

  API.setAppState({ inputDevice: "trackpad" });
  const beforeTrackpadScroll = app.state;
  fireEvent.wheel(canvas, { deltaY: 40 });
  expect(app.state.zoom.value).toBe(beforeTrackpadScroll.zoom.value);
  expect(app.state.scrollY).toBeLessThan(beforeTrackpadScroll.scrollY);
});

it("removes the requested editor entries while keeping search and file export", async () => {
  await render(<ExcalidrawApp />);
  const { app } = window.h;

  expect(app.props.aiEnabled).toBe(false);
  for (const action of [
    "copy",
    "cut",
    "paste",
    "duplicateSelection",
  ] as const) {
    expect(app.actionManager.isActionConfigured(action)).toBe(false);
  }
  expect(app.actionManager.isActionConfigured("copyAsSvg")).toBe(true);

  fireEvent.click(screen.getByTestId("main-menu-trigger"));
  expect(screen.queryByTestId("help-menu-item")).toBeNull();
  expect(screen.queryByTestId("collab-button")).toBeNull();
  expect(screen.getByTestId("search-menu-button")).toBeInTheDocument();
  expect(screen.getByTestId("load-button")).toBeInTheDocument();
  expect(screen.getByTestId("json-export-button")).toBeInTheDocument();
});

it("lets a visible grid coexist with object snapping", async () => {
  await render(<ExcalidrawApp />);
  const { app } = window.h;
  API.setAppState({
    gridModeEnabled: false,
    gridSnapEnabled: true,
    objectsSnapModeEnabled: false,
    gridSize: 20,
  });
  const { actionManager } = app;

  expect(actionManager.isActionEnabled(actionToggleGridSnap)).toBe(false);
  act(() => actionManager.executeAction(actionToggleGridMode));
  expect(actionManager.isActionEnabled(actionToggleGridSnap)).toBe(true);
  expect(app.getEffectiveGridSize()).toBe(20);

  act(() => actionManager.executeAction(actionToggleGridSnap));
  expect(app.state.gridModeEnabled).toBe(true);
  expect(app.getEffectiveGridSize()).toBeNull();

  act(() => actionManager.executeAction(actionToggleObjectsSnapMode));
  expect(app.state.objectsSnapModeEnabled).toBe(true);
  expect(app.state.gridModeEnabled).toBe(true);
  expect(app.getEffectiveGridSize()).toBeNull();

  act(() => actionManager.executeAction(actionToggleGridSnap));
  expect(app.state.objectsSnapModeEnabled).toBe(false);
  expect(app.getEffectiveGridSize()).toBe(20);

  act(() => actionManager.executeAction(actionToggleGridMode));
  expect(app.getEffectiveGridSize()).toBeNull();
});

it("shows byte units in Properties and lets the grid step be typed or stepped", async () => {
  await render(<ExcalidrawApp />);
  API.setAppState({
    stats: { ...window.h.state.stats, open: true },
    gridModeEnabled: true,
    gridStep: 5,
  });
  expect(screen.getByText("Storage")).toBeInTheDocument();
  expect(screen.queryByText("Version")).toBeNull();
  expect(screen.getAllByText(/^[\d.,]+ (B|kB|MB|GB|TB)$/)).toHaveLength(2);

  const field = screen.getByRole("textbox", { name: "Grid step" });
  const increase = screen.getByRole("button", { name: "Increase grid step" });
  const decrease = screen.getByRole("button", { name: "Decrease grid step" });
  fireEvent.click(increase);
  expect(field).toHaveValue("6");
  fireEvent.click(decrease);
  expect(field).toHaveValue("5");
  fireEvent.change(field, { target: { value: "100" } });
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.click(increase);
  expect(field).toHaveValue("100");
  expect(window.h.state.gridStep).toBe(100);
});

it("keeps basic editing shortcuts while disabling the tool and command hotkeys", async () => {
  await render(<ExcalidrawApp />);
  const { app } = window.h;
  const rectangle = API.createElement({ type: "rectangle" });
  API.setElements([rectangle]);
  API.setSelectedElements([rectangle]);
  app.focusContainer();

  fireEvent.keyDown(document, { key: "r", code: "KeyR" });
  expect(app.state.activeTool.type).toBe("selection");
  fireEvent.keyDown(document, {
    key: "/",
    code: "Slash",
    [KEYS.CTRL_OR_CMD]: true,
  });
  expect(app.state.openDialog).toBeNull();

  const clipboardData = new DataTransfer();
  fireEvent(
    document,
    Object.assign(new Event("copy", { bubbles: true, cancelable: true }), {
      clipboardData,
    }),
  );
  await waitFor(() => {
    expect(JSON.parse(clipboardData.getData("text/plain")).elements).toEqual([
      expect.objectContaining({ id: rectangle.id }),
    ]);
  });

  fireEvent.keyDown(document, {
    key: "v",
    code: "KeyV",
    [KEYS.CTRL_OR_CMD]: true,
  });
  Object.assign(document, {
    elementFromPoint: () => GlobalTestState.canvas,
  });
  fireEvent(
    document,
    createPasteEvent({ types: { "text/plain": "Paste still works" } }),
  );
  await waitFor(() => {
    expect(app.scene.getNonDeletedElements()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "text", text: "Paste still works" }),
      ]),
    );
  });
});

it("shows only light and dark and migrates the old system preference to light", async () => {
  localStorage.setItem("excalidraw-theme", "system");
  await render(<ExcalidrawApp />);
  expect(window.h.state.theme).toBe("light");
  expect(localStorage.getItem("excalidraw-theme")).toBe("light");
  API.setAppState({ openMenu: "canvas" });
  const choices = screen
    .getAllByRole("radio")
    .filter((item) => item.getAttribute("name") === "theme");
  expect(choices).toHaveLength(2);
  fireEvent.click(screen.getByRole("radio", { name: /dark mode/i }));
  await waitFor(() => expect(window.h.state.theme).toBe("dark"));
});

it("lists Mermaid directly in More tools", async () => {
  await render(<ExcalidrawApp />);
  fireEvent.click(screen.getByTitle(/more tools/i));
  expect(await screen.findByTestId("toolbar-mermaid")).toBeInTheDocument();
  expect(screen.queryByText("Generate")).toBeNull();
});
