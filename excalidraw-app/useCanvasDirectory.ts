import { useCallback, useEffect, useRef, useState } from "react";

import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { cleanAppStateForExport } from "@excalidraw/excalidraw/appState";
import {
  DEFAULT_COLOR_LIBRARY,
  importLibraryColors,
} from "@excalidraw/excalidraw/colorLibrary";
import { loadFromBlob } from "@excalidraw/excalidraw/data/blob";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";
import { t } from "@excalidraw/excalidraw/i18n";
import { preventUnload } from "@excalidraw/common";
import { getSceneVersion } from "@excalidraw/element";

import {
  getBrowserCanvasDirectory,
  getDesktopCanvasDirectory,
  isCanvasDirectoryConflict,
} from "./data/canvasDirectory";

import type {
  CanvasDirectory,
  CanvasDirectoryWindow,
} from "./data/canvasDirectory";
import type {
  ExcalidrawImperativeAPI,
  ExcalidrawProps,
} from "@excalidraw/excalidraw/types";

type SceneSnapshot = Parameters<NonNullable<ExcalidrawProps["onChange"]>>;

type OpenCanvas = {
  name: string;
  title: string;
  directory: CanvasDirectory;
  revision: string;
  snapshot?: SceneSnapshot;
  sceneVersion?: number;
  exportState?: string;
  pending?: SceneSnapshot;
  saving?: Promise<void>;
};

const saveCanvas = async (board: OpenCanvas) => {
  while (board.pending || board.saving) {
    if (board.saving) {
      await board.saving;
      continue;
    }
    const pending = board.pending!;
    const serialized = serializeAsJSON(...pending, "local");
    board.saving = board.directory
      .write(board.name, board.revision, serialized)
      .then((revision) => {
        board.revision = revision;
        if (board.pending === pending) {
          board.pending = undefined;
        }
      });
    try {
      await board.saving;
    } finally {
      board.saving = undefined;
    }
  }
};

export const useCanvasDirectory = (api: ExcalidrawImperativeAPI | null) => {
  const host = useRef<HTMLDivElement>(null);
  const active = useRef<OpenCanvas | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const locking = useRef(false);
  const [directory, setDirectory] = useState<CanvasDirectory | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [openName, setOpenName] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(true);
  const [browserSupported, setBrowserSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [addedColors, setAddedColors] = useState<readonly string[]>([]);
  const [error, setError] = useState("");

  const hasActive = useCallback(() => active.current !== null, []);

  const showError = (failure: unknown) => {
    if (isCanvasDirectoryConflict(failure)) {
      setError(t("labels.canvasDirectoryConflict"));
    } else {
      setError(t("labels.canvasDirectoryError"));
      console.error(failure);
    }
  };

  const list = async (folder: CanvasDirectory) => {
    const files = await folder.list();
    setNames(
      files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    );
  };

  const getView = () => host.current?.ownerDocument.defaultView;

  const run = async (action: () => Promise<void>) => {
    if (locking.current) {
      return;
    }
    locking.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      if (!(failure instanceof Error && failure.name === "AbortError")) {
        showError(failure);
      }
    } finally {
      locking.current = false;
      setBusy(false);
    }
  };

  const flushActive = async () => {
    getView()?.clearTimeout(timer.current);
    const board = active.current;
    if (board) {
      await saveCanvas(board);
      if (active.current === board) {
        setDirty(Boolean(board.pending));
      }
    }
  };

  useEffect(() => {
    const view = host.current?.ownerDocument
      .defaultView as CanvasDirectoryWindow | null;
    if (!view) {
      return;
    }
    setBrowserSupported(Boolean(view.showDirectoryPicker));
    const desktop = getDesktopCanvasDirectory(view);
    if (desktop) {
      setDirectory(desktop);
      void list(desktop).catch(showError);
    }
    const beforeUnload = (event: BeforeUnloadEvent) => {
      const board = active.current;
      if (!board?.pending && !board?.saving) {
        return;
      }
      if (board) {
        void saveCanvas(board).catch(showError);
      }
      preventUnload(event);
    };
    view.addEventListener("beforeunload", beforeUnload);
    return () => {
      view.clearTimeout(timer.current);
      view.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);

  const track = (...snapshot: SceneSnapshot) => {
    const board = active.current;
    if (!board) {
      return;
    }
    const [elements, appState, files] = snapshot;
    if (appState.name !== board.title || appState.fileHandle) {
      if (board.snapshot) {
        void saveCanvas(board).catch(showError);
        active.current = null;
        setOpenName(null);
        setDirty(false);
        setAddedColors([]);
      }
      return;
    }
    const exportState = JSON.stringify(cleanAppStateForExport(appState));
    const sceneVersion = getSceneVersion(elements);
    const previous = board.snapshot;
    const changed =
      previous &&
      (previous[0] !== elements ||
        board.sceneVersion !== sceneVersion ||
        previous[2] !== files ||
        board.exportState !== exportState);
    board.snapshot = snapshot;
    board.sceneVersion = sceneVersion;
    board.exportState = exportState;
    if (!changed) {
      return;
    }
    board.pending = snapshot;
    setDirty(true);
    const view = getView();
    if (view) {
      view.clearTimeout(timer.current);
      timer.current = view.setTimeout(() => {
        void flushActive().catch(showError);
      }, 600);
    }
  };

  const open = (name: string) =>
    run(async () => {
      const view = getView();
      if (!api || !directory || !view || name === active.current?.name) {
        return;
      }
      const { contents, revision } = await directory.read(name);
      const data = await loadFromBlob(new view.Blob([contents]), null, null);
      await flushActive();
      const current = api.getAppState().colorLibrary ?? DEFAULT_COLOR_LIBRARY;
      const colorLibrary = importLibraryColors(
        current,
        data.elements,
        [data.appState.viewBackgroundColor],
        { reviveRemoved: true },
      );
      const currentColors = new Set(current.colors);
      const title = name.replace(/\.excalidraw$/i, "");
      const board: OpenCanvas = { name, title, directory, revision };
      active.current = board;
      api.history.clear();
      api.addFiles(Object.values(data.files));
      api.updateScene({
        elements: data.elements,
        appState: {
          gridModeEnabled: data.appState.gridModeEnabled,
          gridSize: data.appState.gridSize,
          gridStep: data.appState.gridStep,
          gridSnapEnabled: data.appState.gridSnapEnabled,
          viewBackgroundColor: data.appState.viewBackgroundColor,
          fixedViewBackgroundColor: data.appState.fixedViewBackgroundColor,
          lockedMultiSelections: data.appState.lockedMultiSelections,
          name: title,
          fileHandle: null,
          colorLibrary,
          selectedElementIds: {},
          selectedGroupIds: {},
          editingGroupId: null,
          editingTextElement: null,
          selectedLinearElement: null,
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      if (data.elements.some((element) => !element.isDeleted)) {
        api.setViewport({
          target: data.elements,
          fit: "scale-down",
          offsets: { ui: true },
        });
      }
      setOpenName(name);
      setDirty(false);
      setAddedColors(
        colorLibrary.colors.filter((color) => !currentColors.has(color)),
      );
    });

  const choose = () =>
    run(async () => {
      const view = getView() as CanvasDirectoryWindow | null;
      if (!view?.showDirectoryPicker) {
        return;
      }
      const handle = await view.showDirectoryPicker({
        mode: "readwrite",
        id: "excalidraw-canvas-directory",
      });
      await flushActive();
      const folder = getBrowserCanvasDirectory(handle);
      await list(folder);
      active.current = null;
      setOpenName(null);
      setDirty(false);
      setAddedColors([]);
      setDirectory(folder);
    });

  return {
    host,
    collapsed,
    setCollapsed,
    connected: directory !== null,
    browserSupported,
    names,
    openName,
    busy,
    dirty,
    error,
    addedColors,
    choose,
    open,
    save: () => run(flushActive),
    closeWindow: (close: () => Promise<void>) =>
      run(async () => {
        await flushActive();
        await close();
      }),
    refresh: () =>
      run(async () => {
        if (directory) {
          await list(directory);
        }
      }),
    track,
    hasActive,
  };
};
