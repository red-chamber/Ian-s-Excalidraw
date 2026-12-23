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

const first = "AuditA.excalidraw";
const second = "AuditB.excalidraw";
const rect = (id: string, x = 20) =>
  API.createElement({
    id,
    x,
    y: 50,
    width: 120,
    height: 80,
    type: "rectangle",
  });
const scene = (...elements: ReturnType<typeof rect>[]) =>
  JSON.stringify({
    type: "excalidraw",
    version: 2,
    elements,
    appState: {},
    files: {},
  });

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type CallArgs = Record<string, string>;

function backend(initial: Record<string, string>) {
  let n = 1;
  const disk = new Map(
    Object.entries(initial).map(([name, contents]) => [
      name,
      { contents, revision: "r1" },
    ]),
  );
  const previous = new Map<string, string>();
  const drafts = new Map<string, CallArgs>();
  const writes: CallArgs[] = [];
  let failPrimary = false;
  let failDraft = false;
  let beforeWrite: (() => Promise<void>) | undefined;
  const key = ({ name, id, baseRevision }: CallArgs) =>
    `${name}/${id}/${baseRevision}`;
  const invoke = vi.fn(async (command: string, args?: CallArgs) => {
    switch (command) {
      case "list_directory_canvases":
        return [...disk.keys()];
      case "read_directory_canvas": {
        const target = disk.get(args!.name)!;
        return [target.contents, target.revision];
      }
      case "read_directory_drafts":
        return [...drafts.values()]
          .filter((draft) => draft.name === args!.name)
          .map(({ id, baseRevision, contents }) => [
            id,
            baseRevision,
            1797311320647,
            contents,
          ]);
      case "write_directory_draft":
        if (failDraft) throw Error("Draft unavailable");
        drafts.set(key(args!), args!);
        return undefined;
      case "remove_directory_draft":
        if (drafts.get(key(args!))?.contents === args!.expectedContents)
          drafts.delete(key(args!));
        return undefined;
      case "read_directory_previous":
        return previous.get(args!.name) ?? null;
      case "copy_directory_recovery":
        disk.set(args!.name, { revision: `r${++n}`, contents: args!.contents });
        return args!.name;
      case "write_directory_canvas": {
        writes.push(args!);
        await beforeWrite?.();
        if (failPrimary) throw Error("Disk write unavailable");
        const target = disk.get(args!.name)!;
        if (target.revision !== args!.expectedRevision) {
          throw "This canvas was changed outside the directory panel.";
        }
        previous.set(args!.name, target.contents);
        const revision = `r${++n}`;
        disk.set(args!.name, { revision, contents: args!.contents });
        return revision;
      }
      default:
        throw Error(command);
    }
  });
  const desktop = {
    destroy: vi.fn(async () => {}),
    onCloseRequested: vi.fn(
      async (_handler: (event: { preventDefault(): void }) => Promise<void>) =>
        () => {},
    ),
  };
  vi.stubGlobal("__TAURI__", {
    core: { invoke },
    window: { getCurrentWindow: () => desktop },
  });
  return {
    disk,
    drafts,
    writes,
    invoke,
    desktop,
    async close() {
      await waitFor(() => expect(desktop.onCloseRequested).toHaveBeenCalled());
      await act(() =>
        desktop.onCloseRequested.mock.lastCall![0]({ preventDefault: vi.fn() }),
      );
    },
    external(name: string, contents: string) {
      disk.set(name, { contents, revision: `r${++n}` });
    },
    get(name = first) {
      return JSON.parse(disk.get(name)!.contents);
    },
    fail(primary: boolean, draft: boolean) {
      failPrimary = primary;
      failDraft = draft;
    },
    pauseWrite(callback: () => Promise<void>) {
      beforeWrite = callback;
    },
  };
}

function bind(
  cache: readonly unknown[] | undefined,
  revision = "r1",
  schema = 2,
) {
  if (cache) {
    localStorage.setItem(
      STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
      JSON.stringify(cache),
    );
  }
  localStorage.setItem(
    STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
    JSON.stringify({ name: "AuditA" }),
  );
  localStorage.setItem(
    STORAGE_KEYS.DIRECTORY_CANVAS,
    JSON.stringify({ name: first, revision, schema }),
  );
}

async function panel() {
  await render(<ExcalidrawApp />);
  const main = screen.getByRole("complementary", { name: "Directory" });
  const dir = within(main);
  fireEvent.click(dir.getByRole("button", { name: "Expand directory" }));
  return {
    main,
    dir,
    save: () => dir.getByRole("button", { name: "Save canvas" }),
  };
}

async function open(
  dir: Awaited<ReturnType<typeof panel>>["dir"],
  name = "AuditA",
) {
  fireEvent.click(await dir.findByRole("button", { name }));
  await waitFor(() =>
    expect(dir.getByRole("button", { name })).toHaveAttribute(
      "aria-current",
      "page",
    ),
  );
}

const ids = () =>
  window.h.app.scene.getNonDeletedElements().map(({ id }) => id);
const move = (id: string, x: number) =>
  act(() => API.updateElement(window.h.app.scene.getElement(id)!, { x }));

it.each([undefined, [], "malformed"] as const)(
  "loads disk rather than trusting a missing or partial previous session cache %j",
  async (cache) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    bind(cache === "malformed" ? undefined : cache);
    if (cache === "malformed") {
      localStorage.setItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS, "{");
    }
    const stored = backend({ [first]: scene(rect("on-disk")) });
    const timer = vi.spyOn(window, "setInterval");
    const view = await panel();
    await waitFor(() => expect(view.save()).toBeEnabled());
    expect(ids()).toEqual(["on-disk"]);
    const tick = timer.mock.calls.find(
      ([, ms]) => ms === CANVAS_AUTOSAVE_INTERVAL,
    )![0] as () => void;
    await act(async () => tick());
    expect(stored.writes).toHaveLength(0);
    expect(stored.get().elements[0].id).toBe("on-disk");
  },
);

it("loads the latest externally changed file and preserves a legacy cache only as a recovery copy", async () => {
  const original = rect("same-id");
  bind([{ ...original, x: 400 }], "external-old", 1);
  const stored = backend({ [first]: scene({ ...original, x: 60 }) });
  const view = await panel();
  await waitFor(() => expect(view.save()).toBeEnabled());
  expect(window.h.app.scene.getElement(original.id)?.x).toBe(60);
  expect(stored.writes).toHaveLength(0);
  await waitFor(() => expect(stored.drafts.size).toBe(1));
  expect(
    JSON.parse([...stored.drafts.values()][0].contents).elements[0].x,
  ).toBe(400);
});

it("does not infer the writer's file from a title with no directory binding", async () => {
  const original = rect("same-id");
  localStorage.setItem(
    STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
    JSON.stringify([original]),
  );
  localStorage.setItem(
    STORAGE_KEYS.LOCAL_STORAGE_APP_STATE,
    JSON.stringify({ name: "AuditA" }),
  );
  const stored = backend({ [first]: scene(original, rect("other", 60)) });
  const view = await panel();
  expect(view.save()).toBeDisabled();
  fireEvent.keyDown(view.main, { key: "s", [KEYS.CTRL_OR_CMD]: true });
  await act(async () => {});
  expect(stored.writes).toHaveLength(0);
});

it("saves the original and detaches before an import without a file handle replaces the scene", async () => {
  const stored = backend({ [first]: scene(rect("original")) });
  const view = await panel();
  await open(view.dir);
  move("original", 300);
  const imported = new File([scene(rect("imported"))], "different.excalidraw", {
    type: "application/json",
  });
  await act(async () => {
    expect(await window.h.app.loadFileToCanvas(imported, null)).toBe(true);
  });
  expect(view.save()).toBeDisabled();
  expect(ids()).toEqual(["imported"]);
  expect(stored.get().elements[0]).toMatchObject({ id: "original", x: 300 });
});

it("keeps a conflicting draft across a switch and can copy it without overwriting the external edits", async () => {
  const stored = backend({
    [first]: scene(rect("original")),
    [second]: scene(rect("other")),
  });
  const view = await panel();
  await open(view.dir);
  move("original", 300);
  stored.external(first, scene(rect("external", 600)));
  await open(view.dir, "AuditB");
  expect(stored.get().elements[0]).toMatchObject({ id: "external", x: 600 });
  expect(stored.drafts.size).toBe(1);
  await open(view.dir, "AuditA");
  expect(ids()).toEqual(["external"]);
  const recovery = await view.dir.findByText(/Recovery \(1\)/);
  fireEvent.click(recovery);
  fireEvent.click(
    view.dir.getByRole("button", { name: "Copy draft as canvas" }),
  );
  await waitFor(() =>
    expect(stored.disk.has("AuditA - Recovered draft.excalidraw")).toBe(true),
  );
  expect(stored.get("AuditA - Recovered draft.excalidraw").elements[0].x).toBe(
    300,
  );
  expect(stored.get().elements[0].x).toBe(600);
});

it("reopens an externally updated active file and closes when the disk version is newer and the local scene is clean", async () => {
  const stored = backend({ [first]: scene(rect("before")) });
  const view = await panel();
  await open(view.dir);
  stored.external(first, scene(rect("newer", 100)));
  fireEvent.click(view.dir.getByRole("button", { name: "AuditA" }));
  await waitFor(() => expect(ids()).toEqual(["newer"]));
  stored.external(first, scene(rect("latest", 200)));
  await stored.close();
  expect(stored.desktop.destroy).toHaveBeenCalledTimes(1);
  expect(stored.writes).toHaveLength(0);
  expect(stored.get().elements[0].id).toBe("latest");
});

it("keeps the current scene open when neither the original nor a recovery draft can be saved", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const stored = backend({
    [first]: scene(rect("original")),
    [second]: scene(rect("other")),
  });
  const view = await panel();
  await open(view.dir);
  move("original", 300);
  stored.fail(true, true);
  fireEvent.click(view.dir.getByRole("button", { name: "AuditB" }));
  await waitFor(() =>
    expect(view.dir.getByRole("alert")).toHaveTextContent(/operation failed/i),
  );
  expect(ids()).toEqual(["original"]);
  await stored.close();
  expect(stored.desktop.destroy).not.toHaveBeenCalled();
  expect(window.h.app.scene.getElement("original")?.x).toBe(300);
});

it("persists a per-board draft before the timer and refuses to replace other unsaved edits", async () => {
  const stored = backend({ [first]: scene(rect("original")) });
  bind(undefined);
  const view = await panel();
  await waitFor(() => expect(view.save()).toBeEnabled());
  move("original", 80);
  await waitFor(() => expect(stored.drafts.size).toBe(1), { timeout: 1500 });
  expect(stored.writes).toHaveLength(0);
  const copy = [...stored.drafts.values()][0];
  // Another session has a draft based on the same disk version.
  stored.drafts.set("other-session", { ...copy, id: "other-session" });
  fireEvent.click(view.dir.getByRole("button", { name: "Refresh directory" }));
  const recovery = await view.dir.findByText(/Recovery \(2\)/);
  fireEvent.click(recovery);
  fireEvent.click(
    view.dir.getAllByRole("button", { name: "Continue draft" })[0],
  );
  await waitFor(() =>
    expect(view.dir.getByText(/save the current edits/i)).toBeInTheDocument(),
  );
  expect(stored.writes).toHaveLength(0);
});

it("recovers a draft based on the current revision, then clears it only after a successful save", async () => {
  const original = rect("original");
  bind(undefined);
  const stored = backend({ [first]: scene(original) });
  stored.drafts.set(`${first}/previous-process/r1`, {
    name: first,
    id: "previous-process",
    baseRevision: "r1",
    contents: scene({ ...original, x: 80 }),
  });
  const view = await panel();
  const recovery = await view.dir.findByText(/Recovery \(1\)/);
  expect(window.h.app.scene.getElement("original")?.x).toBe(20);
  fireEvent.click(recovery);
  fireEvent.click(view.dir.getByRole("button", { name: "Continue draft" }));
  await waitFor(() =>
    expect(window.h.app.scene.getElement("original")?.x).toBe(80),
  );
  expect(stored.get().elements[0].x).toBe(20);
  fireEvent.click(view.save());
  await waitFor(() => expect(stored.get().elements[0].x).toBe(80));
  await waitFor(() => expect(stored.drafts.size).toBe(0));
});

it("waits for an in-flight image insertion before writing the scene and closing", async () => {
  const stored = backend({ [first]: "" });
  const view = await panel();
  await open(view.dir);
  const app = window.h.app;
  let resolveImage!: () => void;
  const pending = new Promise<void>((resolve) => {
    resolveImage = resolve;
  });
  const initialize = vi
    .spyOn(app as any, "initializeImage")
    .mockImplementation(async (placeholder) => {
      await pending;
      app.addFiles([
        {
          id: "image-binary" as any,
          mimeType: "image/svg+xml",
          dataURL: "data:image/svg+xml;base64,PHN2Zy8+" as any,
          created: Date.now(),
        },
      ]);
      return {
        ...(placeholder as any),
        fileId: "image-binary",
        status: "saved",
      };
    });
  const file = new File(
    ['<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'],
    "tiny.svg",
    {
      type: "image/svg+xml",
    },
  );
  let inserting!: Promise<void>;
  act(() => {
    inserting = app.insertImages([file], 50, 50);
  });
  await waitFor(() => expect(initialize).toHaveBeenCalledTimes(1));
  let closing!: Promise<void>;
  act(() => {
    closing = stored.close();
  });
  await new Promise((resolve) => setTimeout(resolve, 110));
  expect(stored.desktop.destroy).not.toHaveBeenCalled();
  expect(stored.writes).toHaveLength(0);
  await act(async () => {
    resolveImage();
    await inserting;
  });
  await closing;
  expect(stored.desktop.destroy).toHaveBeenCalledTimes(1);
  expect(stored.get().elements[0]).toMatchObject({
    type: "image",
    fileId: "image-binary",
  });
  expect(stored.get().files["image-binary"].dataURL).toContain(
    "data:image/svg+xml",
  );
});
