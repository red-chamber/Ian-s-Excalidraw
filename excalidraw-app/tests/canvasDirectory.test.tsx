import { KEYS } from "@excalidraw/common";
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
import { STORAGE_KEYS } from "../app_constants";
import { CANVAS_AUTOSAVE_INTERVAL } from "../useCanvasDirectory";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

it("saves to the open directory file from the button and Ctrl+S while editing text", async () => {
  const boardName = "Current.excalidraw";
  const contents = new Map([
    [boardName, ""],
    ["Other.excalidraw", ""],
  ]);
  let revision = "initial";
  const write = vi.fn(async (args: Record<string, string>) => {
    expect(args.name).toBe(boardName);
    expect(args.expectedRevision).toBe(revision);
    contents.set(args.name, args.contents);
    revision = String(write.mock.calls.length);
    return revision;
  });
  const invoke = vi.fn(
    async (command: string, args?: Record<string, string>) => {
      switch (command) {
        case "read_directory_drafts":
          return [];
        case "write_directory_draft":
        case "remove_directory_draft":
          return undefined;
        case "list_directory_canvases":
          return [...contents.keys()];
        case "read_directory_canvas":
          return [contents.get(args!.name), revision];
        case "write_directory_canvas":
          return write(args!);
        default:
          throw new Error(command);
      }
    },
  );
  vi.stubGlobal("__TAURI__", { core: { invoke } });

  await render(<ExcalidrawApp />);
  const { app } = window.h;
  const panel = screen.getByRole("complementary", { name: "Directory" });
  const directory = within(panel);
  fireEvent.click(directory.getByRole("button", { name: "Expand directory" }));
  const button = await directory.findByRole("button", { name: "Save canvas" });
  expect(button).toBeDisabled();
  expect(fireEvent.keyDown(panel, { key: "s", [KEYS.CTRL_OR_CMD]: true })).toBe(
    false,
  );
  expect(write).not.toHaveBeenCalled();

  fireEvent.click(directory.getByRole("button", { name: "Current" }));
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
  expect(JSON.parse(contents.get(boardName)!)).toMatchObject({
    type: "excalidraw",
    elements: [],
  });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(
    directory.getByRole("button", { name: "Collapse directory" }),
  );

  const card = API.createElement({
    type: "rectangle",
    x: 70,
    y: 80,
    width: 200,
    height: 100,
  });
  API.setElements([card]);
  let labelId: string | undefined;
  act(() => {
    const label = app.text.ensureShapeTextBox(card)!;
    labelId = label.id;
    app.text.startTextEditing({
      sceneX: label.x,
      sceneY: label.y,
      textElement: label,
    });
  });
  const editor = panel.ownerDocument.querySelector<HTMLTextAreaElement>(
    "textarea.excalidraw-wysiwyg",
  )!;
  fireEvent.input(editor, { target: { value: "现有文件原地保存" } });
  expect(
    fireEvent.keyDown(editor, { key: "s", [KEYS.CTRL_OR_CMD]: true }),
  ).toBe(false);
  await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
  const saved = JSON.parse(contents.get(boardName)!);
  expect(saved.elements).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: labelId,
        containerId: card.id,
        originalText: "现有文件原地保存",
      }),
    ]),
  );
  expect(app.state.editingTextElement?.id).toBe(labelId);
  expect(contents.get("Other.excalidraw")).toBe("");
});

it("overwrites a newly opened blank file on the three-minute timer", async () => {
  const setIntervalSpy = vi.spyOn(window, "setInterval");
  const contents = new Map<string, string>();
  const invoke = vi.fn(
    async (command: string, args?: Record<string, string>) => {
      switch (command) {
        case "read_directory_drafts":
          return [];
        case "write_directory_draft":
        case "remove_directory_draft":
          return undefined;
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
  vi.stubGlobal("__TAURI__", { core: { invoke } });

  await render(<ExcalidrawApp />);
  const { app } = window.h;
  const old = API.createElement({
    type: "rectangle",
    x: 20,
    y: 30,
    width: 80,
    height: 50,
  });
  API.setElements([old]);
  const directory = within(
    screen.getByRole("complementary", { name: "Directory" }),
  );
  fireEvent.click(directory.getByRole("button", { name: "Expand directory" }));
  expect(directory.queryByRole("button", { name: "Blank" })).toBeNull();

  contents.set("Blank.excalidraw", "");
  contents.set("Broken.excalidraw", "{broken");
  fireEvent.click(directory.getByRole("button", { name: "Refresh directory" }));
  fireEvent.click(await directory.findByRole("button", { name: "Blank" }));
  await waitFor(() => expect(app.state.name).toBe("Blank"));
  expect(app.scene.getNonDeletedElements()).toHaveLength(0);
  expect(directory.queryByRole("alert")).toBeNull();
  expect(contents.get("Blank.excalidraw")).toBe("");

  const added = API.createElement({
    type: "rectangle",
    x: 75,
    y: 40,
    width: 120,
    height: 80,
  });
  API.setElements([added]);
  expect(contents.get("Blank.excalidraw")).toBe("");
  const autosaveTick = setIntervalSpy.mock.calls.find(
    ([, interval]) => interval === 180_000,
  )?.[0];
  expect(CANVAS_AUTOSAVE_INTERVAL).toBe(180_000);
  expect(typeof autosaveTick).toBe("function");
  act(() => (autosaveTick as () => void)());
  await waitFor(
    () =>
      expect(invoke).toHaveBeenCalledWith("write_directory_canvas", {
        name: "Blank.excalidraw",
        expectedRevision: "initial",
        contents: expect.any(String),
      }),
    { timeout: 2500 },
  );
  expect(JSON.parse(contents.get("Blank.excalidraw")!)).toMatchObject({
    type: "excalidraw",
    version: 2,
    elements: [{ id: added.id }],
  });

  const expectedError = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    fireEvent.click(directory.getByRole("button", { name: "Broken" }));
    await waitFor(() =>
      expect(directory.getByRole("alert")).toHaveTextContent(
        "Directory operation failed",
      ),
    );
    expect(app.state.name).toBe("Blank");
    expect(app.scene.getNonDeletedElements().map(({ id }) => id)).toEqual([
      added.id,
    ]);
    expect(contents.get("Broken.excalidraw")).toBe("{broken");
  } finally {
    expectedError.mockRestore();
    setIntervalSpy.mockRestore();
  }
});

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
        case "read_directory_drafts":
          return [];
        case "write_directory_draft":
        case "remove_directory_draft":
          return undefined;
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
    destroy: vi.fn(async () => undefined),
    onCloseRequested: vi.fn(
      async (_handler: (event: { preventDefault(): void }) => Promise<void>) =>
        () => {},
    ),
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
  await waitFor(() =>
    expect(desktopWindow.onCloseRequested).toHaveBeenCalled(),
  );
  const [requestClose] = desktopWindow.onCloseRequested.mock.lastCall!;
  const event = { preventDefault: vi.fn() };
  await act(() => requestClose(event));
  expect(event.preventDefault).toHaveBeenCalledTimes(1);
  expect(desktopWindow.destroy).toHaveBeenCalledTimes(1);
  expect(JSON.parse(contents.get("Second.excalidraw")!).elements[0].x).toBe(72);
  expect(desktopWindow.close).not.toHaveBeenCalled();
});

it("opens the bound file from disk on startup and queues a second manual save", async () => {
  const name = "Resumed.excalidraw";
  const original = API.createElement({ type: "rectangle", x: 20, y: 20 });
  const edited = { ...original, x: 40, version: original.version + 1 };
  const contents = JSON.stringify({
    type: "excalidraw",
    version: 2,
    elements: [original],
    appState: {},
    files: {},
  });
  localStorage.setItem(
    STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
    JSON.stringify([edited]),
  );
  localStorage.setItem(
    STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
    JSON.stringify({ name: "Resumed" }),
  );
  localStorage.setItem(
    STORAGE_KEYS.DIRECTORY_CANVAS,
    JSON.stringify({ name, revision: "initial", schema: 2 }),
  );
  let finishFirst!: (revision: string) => void;
  const firstWrite = new Promise<string>((resolve) => {
    finishFirst = resolve;
  });
  const write = vi
    .fn(async (_args: Record<string, string>) => "final")
    .mockImplementationOnce(() => firstWrite);
  vi.stubGlobal("__TAURI__", {
    core: {
      invoke: async (command: string, args?: Record<string, string>) => {
        switch (command) {
          case "read_directory_drafts":
          return [];
        case "write_directory_draft":
        case "remove_directory_draft":
          return undefined;
        case "list_directory_canvases":
            return [name];
          case "read_directory_canvas":
            return [contents, "initial"];
          case "write_directory_canvas":
            return write(args!);
          default:
            throw new Error(command);
        }
      },
    },
  });

  await render(<ExcalidrawApp />);
  const panel = within(
    screen.getByRole("complementary", { name: "Directory" }),
  );
  fireEvent.click(panel.getByRole("button", { name: "Expand directory" }));
  const button = await panel.findByRole("button", { name: "Save canvas" });
  await waitFor(() => expect(button).toBeEnabled());
  expect(localStorage.getItem(STORAGE_KEYS.DIRECTORY_CANVAS)).toContain(name);
  expect(window.h.app.scene.getElement(original.id)?.x).toBe(20);
  act(() =>
    API.updateElement(window.h.app.scene.getElement(original.id)!, { x: 40 }),
  );
  fireEvent.click(button);
  await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
  expect(JSON.parse(write.mock.calls[0][0].contents).elements[0].x).toBe(40);
  expect(button).toBeEnabled();

  act(() =>
    API.updateElement(window.h.app.scene.getElement(original.id)!, { x: 75 }),
  );
  fireEvent.keyDown(button, { key: "s", [KEYS.CTRL_OR_CMD]: true });
  expect(write).toHaveBeenCalledTimes(1);
  await act(async () => finishFirst("second revision"));
  await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
  expect(write.mock.calls[1][0].expectedRevision).toBe("second revision");
  expect(JSON.parse(write.mock.calls[1][0].contents).elements[0].x).toBe(75);
});
