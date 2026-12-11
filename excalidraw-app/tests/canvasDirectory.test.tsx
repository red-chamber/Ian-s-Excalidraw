import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@excalidraw/excalidraw/tests/test-utils";

import ExcalidrawApp from "../App";

afterEach(() => vi.unstubAllGlobals());

it("saves to the previous directory file and restores deleted and missing colors on open", async () => {
  const first = API.createElement({
    type: "rectangle",
    id: "first",
    x: 25,
    y: 40,
    width: 80,
    height: 50,
    strokeColor: "#13579b",
  });
  const second = API.createElement({
    type: "rectangle",
    id: "second",
    x: 60,
    y: 50,
    width: 80,
    height: 50,
    backgroundColor: "#46789a",
  });
  const data = (element: typeof first, viewBackgroundColor = "#ffffff") =>
    JSON.stringify({
      type: "excalidraw",
      version: 2,
      elements: [element],
      appState: { viewBackgroundColor, fixedViewBackgroundColor: true },
      files: {},
    });
  const contents = new Map([
    ["First.excalidraw", data(first)],
    ["Second.excalidraw", data(second, "#202020")],
  ]);
  const invoke = vi.fn(
    async (command: string, args?: Record<string, string>) => {
      switch (command) {
        case "list_directory_canvases":
          return [...contents.keys()];
        case "read_directory_canvas":
          return [contents.get(args!.name), "initial"];
        case "write_directory_canvas":
          contents.set(args!.name, args!.contents);
          return "written";
        default:
          throw new Error(command);
      }
    },
  );
  const desktopWindow = {
    minimize: vi.fn(async () => undefined),
    toggleMaximize: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
  };
  vi.stubGlobal("__TAURI__", {
    core: { invoke },
    window: { getCurrentWindow: () => desktopWindow },
  });

  await render(<ExcalidrawApp />);
  const directoryPanel = screen.getByRole("complementary", {
    name: "Directory",
  });
  expect(
    directoryPanel.closest(".exc-region-top-left-host-slot"),
  ).not.toBeNull();
  const directory = within(directoryPanel);
  expect(directory.queryByRole("button", { name: "First" })).toBeNull();
  fireEvent.click(directory.getByRole("button", { name: "Expand directory" }));
  const file = await directory.findByRole("button", { name: "First" });
  act(() =>
    API.setAppState({
      colorLibrary: {
        colors: ["#000000", "#ffffff"],
        removed: ["#13579b"],
        recentlyRemoved: ["#13579b"],
      },
    }),
  );
  fireEvent.click(file);
  await waitFor(() =>
    expect(window.h.app.scene.getElement(first.id)).toBeTruthy(),
  );
  expect(window.h.app.state.colorLibrary?.colors).toContain("#13579b");
  expect(window.h.app.state.colorLibrary?.removed).toEqual([]);
  expect(window.h.app.state.colorLibrary?.recentlyRemoved).toEqual([]);
  expect(directory.getByRole("status")).toHaveTextContent("#13579B");

  const getViewport = () => {
    const { width, height, offsetLeft, offsetTop, scrollX, scrollY, zoom } =
      window.h.app.state;
    return { width, height, offsetLeft, offsetTop, scrollX, scrollY, zoom };
  };
  const openedViewport = getViewport();
  fireEvent.click(
    directory.getByRole("button", { name: "Collapse directory" }),
  );
  expect(directory.queryByRole("button", { name: "Second" })).toBeNull();
  expect(getViewport()).toEqual(openedViewport);
  fireEvent.click(directory.getByRole("button", { name: "Expand directory" }));
  expect(getViewport()).toEqual(openedViewport);
  act(() =>
    API.updateElement(window.h.app.scene.getElement(first.id)!, { x: 42 }),
  );
  fireEvent.click(directory.getByRole("button", { name: "Second" }));

  await waitFor(() =>
    expect(window.h.app.scene.getElement(second.id)).toBeTruthy(),
  );
  expect(JSON.parse(contents.get("First.excalidraw")!).elements[0].x).toBe(42);
  expect(JSON.parse(contents.get("Second.excalidraw")!).elements[0].x).toBe(
    second.x,
  );
  expect(window.h.app.state.colorLibrary?.colors).toContain("#46789a");
  expect(directory.getByRole("status")).toHaveTextContent("#46789A");

  const controls = within(
    screen.getByRole("group", { name: "Window controls" }),
  );
  fireEvent.click(controls.getByRole("button", { name: "Minimize window" }));
  fireEvent.click(
    controls.getByRole("button", { name: "Maximize or restore window" }),
  );
  expect(desktopWindow.minimize).toHaveBeenCalledTimes(1);
  expect(desktopWindow.toggleMaximize).toHaveBeenCalledTimes(1);
  act(() =>
    API.updateElement(window.h.app.scene.getElement(second.id)!, { x: 72 }),
  );
  fireEvent.click(controls.getByRole("button", { name: "Close window" }));
  await waitFor(() => expect(desktopWindow.close).toHaveBeenCalledTimes(1));
  expect(JSON.parse(contents.get("Second.excalidraw")!).elements[0].x).toBe(72);
});
