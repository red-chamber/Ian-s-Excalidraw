import { useCallback, useEffect, useRef, useState } from "react";

import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { cleanAppStateForExport } from "@excalidraw/excalidraw/appState";
import {
  DEFAULT_COLOR_LIBRARY,
  importLibraryColors,
} from "@excalidraw/excalidraw/colorLibrary";
import { loadFromBlob } from "@excalidraw/excalidraw/data/blob";
import { restoreAppState } from "@excalidraw/excalidraw/data/restore";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";
import { t } from "@excalidraw/excalidraw/i18n";
import { KEYS, preventUnload } from "@excalidraw/common";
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
  const [addedColors, setAddedColors] = useState<readonly string[]>([]);
  const [error, setError] = useState("");

  const hasActive = useCallback(() => active.current !== null, []);

  const showError = useCallback((failure: unknown) => {
    const isConflict = isCanvasDirectoryConflict(failure);
    const message = t(
      isConflict
        ? "labels.canvasDirectoryConflict"
        : "labels.canvasDirectoryError",
    );
    setError(message);
    if (!isConflict) {
      console.error(failure);
    }
    return message;
  }, []);

  const list = async (folder: CanvasDirectory) => {
    const files = await folder.list();
    setNames(
      files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    );
  };

  const getView = useCallback(
    () => host.current?.ownerDocument.defaultView,
    [],
  );

  const run = useCallback(
    async (
      action: () => Promise<void>,
      onError?: (message: string) => void,
    ) => {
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
          const message = showError(failure);
          onError?.(message);
        }
      } finally {
        locking.current = false;
        setBusy(false);
      }
    },
    [showError],
  );

  const flushActive = useCallback(async () => {
    getView()?.clearTimeout(timer.current);
    const board = active.current;
    if (board) {
      await saveCanvas(board);
    }
  }, [getView]);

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
  }, [showError]);

  const track = useCallback(
    (...snapshot: SceneSnapshot) => {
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
      const view = getView();
      if (view) {
        view.clearTimeout(timer.current);
        timer.current = view.setTimeout(() => {
          void flushActive().catch(showError);
        }, 600);
      }
    },
    [flushActive, getView, showError],
  );

  const save = useCallback(() => {
    const board = active.current;
    if (!api || !board) {
      return;
    }
    return run(
      async () => {
        const appState = api.getAppState();
        if (appState.name !== board.title || appState.fileHandle) {
          return;
        }
        const snapshot: SceneSnapshot = [
          api.getSceneElementsIncludingDeleted(),
          appState,
          api.getFiles(),
        ];
        track(...snapshot);
        board.pending ??= snapshot;
        await flushActive();
        api.setToast({
          message: t("toast.fileSavedToFilename").replace(
            "{filename}",
            () => `"${board.name}"`,
          ),
          duration: 1500,
        });
      },
      (message) => api.setToast({ message }),
    );
  }, [api, flushActive, run, track]);

  useEffect(() => {
    const view = getView();
    if (!view || !api) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event[KEYS.CTRL_OR_CMD] ||
        event.shiftKey ||
        event.altKey ||
        event.isComposing ||
        event.key.toLowerCase() !== KEYS.S ||
        (!active.current && api.getAppState().fileHandle)
      ) {
        return;
      }
      // Handle the shortcut before the editor or browser can open Save As.
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        void save();
      }
    };
    view.addEventListener("keydown", onKeyDown, true);
    return () => view.removeEventListener("keydown", onKeyDown, true);
  }, [api, getView, save]);

  const open = (name: string) =>
    run(async () => {
      const view = getView();
      if (!api || !directory || !view || name === active.current?.name) {
        return;
      }
      const { contents, revision } = await directory.read(name);
      const data = contents.trim()
        ? await loadFromBlob(new view.Blob([contents]), null, null)
        : {
            elements: [],
            appState: restoreAppState(
              { fixedViewBackgroundColor: false },
              null,
            ),
            files: {},
          };
      await flushActive();
      const current = api.getAppState().colorLibrary ?? DEFAULT_COLOR_LIBRARY;
      const colorLibrary = importLibraryColors(
        current,
        data.elements,
        [data.appState.viewBackgroundColor],
        { reviveRemoved: true, legacyFrameTitleColors: false },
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
    error,
    addedColors,
    choose,
    open,
    save,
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
