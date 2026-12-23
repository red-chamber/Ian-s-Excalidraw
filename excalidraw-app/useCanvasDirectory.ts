import { useCallback, useEffect, useRef, useState } from "react";

import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import {
  DEFAULT_COLOR_LIBRARY,
  importLibraryColors,
} from "@excalidraw/excalidraw/colorLibrary";
import { loadFromBlob } from "@excalidraw/excalidraw/data/blob";
import { restoreAppState } from "@excalidraw/excalidraw/data/restore";
import { serializeAsJSON } from "@excalidraw/excalidraw/data/json";
import { t } from "@excalidraw/excalidraw/i18n";
import { KEYS, preventUnload } from "@excalidraw/common";

import { STORAGE_KEYS } from "./app_constants";
import {
  CanvasDirectoryConflict,
  getBrowserCanvasDirectory,
  getDesktopCanvasDirectory,
  isCanvasDirectoryConflict,
} from "./data/canvasDirectory";

import type {
  CanvasDirectory,
  CanvasDirectoryWindow,
  CanvasDraft,
} from "./data/canvasDirectory";
import type {
  ExcalidrawImperativeAPI,
  ExcalidrawProps,
} from "@excalidraw/excalidraw/types";

type SceneSnapshot = Parameters<NonNullable<ExcalidrawProps["onChange"]>>;
type LoadedCanvas = Awaited<ReturnType<typeof loadFromBlob>>;
type CanvasBinding = { name: string; revision: string; schema?: number };
type RecoveryTarget = { name: string; directory: CanvasDirectory };
type OpenCanvas = CanvasBinding & {
  directory: CanvasDirectory;
  files: SceneSnapshot[2];
  savedContents: string;
  needsInitialWrite: boolean;
  draft?: CanvasDraft;
  adoptedDraft?: CanvasDraft;
};

export const CANVAS_AUTOSAVE_INTERVAL = 3 * 60 * 1000;
const DRAFT_INTERVAL = 450;
const IMAGE_WAIT_LIMIT = 10_000;
const BINDING_SCHEMA = 2;
const canvasTitle = (name: string) => name.replace(/\.excalidraw$/i, "");
const recoveryName = (name: string, kind: string) =>
  `${canvasTitle(name)} - ${kind}.excalidraw`;

class CanvasImagesPending extends Error {}

const getSnapshot = (editor: ExcalidrawImperativeAPI): SceneSnapshot => [
  editor.getSceneElementsIncludingDeleted(),
  editor.getAppState(),
  editor.getFiles(),
];

const serializeSnapshot = (
  board: Pick<OpenCanvas, "files">,
  [elements, state, files]: SceneSnapshot,
) => serializeAsJSON(elements, state, { ...board.files, ...files }, "local");

const hasMissingImages = (
  board: Pick<OpenCanvas, "files">,
  [elements, , files]: SceneSnapshot,
) =>
  elements.some(
    (element) =>
      element.type === "image" &&
      !element.isDeleted &&
      (!element.fileId ||
        !(files[element.fileId] ?? board.files[element.fileId])?.dataURL),
  );

const loadCanvas = async (
  view: CanvasDirectoryWindow,
  contents: string,
): Promise<LoadedCanvas> => {
  if (!contents.trim()) {
    return {
      elements: [],
      appState: restoreAppState({ fixedViewBackgroundColor: false }, null),
      files: {},
    };
  }
  const data = JSON.parse(contents);
  if (data?.type !== "excalidraw" || !Array.isArray(data.elements)) {
    throw new Error("Invalid canvas file");
  }
  return loadFromBlob(new view.Blob([contents]), null, null);
};

const readBinding = (view: CanvasDirectoryWindow): CanvasBinding | null => {
  try {
    const value = JSON.parse(
      view.localStorage.getItem(STORAGE_KEYS.DIRECTORY_CANVAS) ?? "null",
    );
    return typeof value?.name === "string" &&
      typeof value?.revision === "string"
      ? { name: value.name, revision: value.revision, schema: value.schema }
      : null;
  } catch {
    return null;
  }
};

const rememberBinding = (
  view: CanvasDirectoryWindow | null,
  board: CanvasBinding | null,
) => {
  if (!getDesktopCanvasDirectory(view)) {
    return;
  }
  try {
    if (board) {
      view!.localStorage.setItem(
        STORAGE_KEYS.DIRECTORY_CANVAS,
        JSON.stringify({
          name: board.name,
          revision: board.revision,
          schema: BINDING_SCHEMA,
        }),
      );
    } else {
      view!.localStorage.removeItem(STORAGE_KEYS.DIRECTORY_CANVAS);
    }
  } catch {
    // File and draft operations do not depend on Web Storage.
  }
};

export const useCanvasDirectory = (api: ExcalidrawImperativeAPI | null) => {
  const host = useRef<HTMLDivElement>(null);
  const active = useRef<OpenCanvas | null>(null);
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const closing = useRef<Promise<boolean> | null>(null);
  const intervalQueued = useRef(false);
  const draftTimer = useRef<{ view: CanvasDirectoryWindow; id: number } | null>(
    null,
  );
  const sessionId = useRef("");
  const [directory, setDirectory] = useState<CanvasDirectory | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [openName, setOpenName] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(true);
  const [browserSupported, setBrowserSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [addedColors, setAddedColors] = useState<readonly string[]>([]);
  const [drafts, setDrafts] = useState<CanvasDraft[]>([]);
  const [failedTarget, setFailedTarget] = useState<RecoveryTarget | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const getView = useCallback(
    () =>
      host.current?.ownerDocument.defaultView as CanvasDirectoryWindow | null,
    [],
  );
  const getSession = useCallback(() => {
    sessionId.current ||= Array.from(
      getView()!.crypto.getRandomValues(new Uint8Array(16)),
    )
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return sessionId.current;
  }, [getView]);
  const hasActive = useCallback(() => active.current !== null, []);
  const clearDraftTimer = useCallback(() => {
    if (draftTimer.current) {
      draftTimer.current.view.clearTimeout(draftTimer.current.id);
      draftTimer.current = null;
    }
  }, []);

  const run = useCallback(
    (
      action: () => Promise<void>,
      { showBusy = false, notify = false } = {},
    ) => {
      const operation = pending.current.then(async () => {
        if (showBusy) setBusy(true);
        try {
          await action();
          setError("");
          return true;
        } catch (failure) {
          if (!(failure instanceof Error && failure.name === "AbortError")) {
            const message =
              failure instanceof CanvasImagesPending
                ? t("labels.canvasDirectoryImagesPending")
                : isCanvasDirectoryConflict(failure)
                ? t("labels.canvasDirectoryConflict")
                : t("labels.canvasDirectoryError");
            if (message === t("labels.canvasDirectoryError"))
              console.error(failure);
            setError(message);
            if (notify) api?.setToast({ message });
          }
          return false;
        } finally {
          if (showBusy) setBusy(false);
        }
      });
      pending.current = operation;
      return operation;
    },
    [api],
  );

  const list = useCallback(async (folder: CanvasDirectory) => {
    const files = await folder.list();
    setNames(
      files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    );
  }, []);

  const setActive = useCallback(
    (board: OpenCanvas | null) => {
      clearDraftTimer();
      active.current = board;
      setOpenName(board?.name ?? null);
      setFailedTarget(null);
      rememberBinding(getView(), board);
      if (!board) {
        setAddedColors([]);
        setDrafts([]);
      }
    },
    [clearDraftTimer, getView],
  );

  const refreshDrafts = useCallback(
    async (board: OpenCanvas, diskContents?: string) => {
      const entries = await board.directory.drafts(board.name);
      if (active.current === board) {
        setDrafts(
          entries.filter(
            (draft) =>
              draft.contents !== board.savedContents &&
              draft.contents !== diskContents &&
              !(
                draft.id === board.adoptedDraft?.id &&
                draft.revision === board.adoptedDraft.revision
              ),
          ),
        );
      }
    },
    [],
  );

  const readCanvas = useCallback(
    async (
      view: CanvasDirectoryWindow,
      folder: CanvasDirectory,
      name: string,
      cached?: { revision: string; data: LoadedCanvas },
    ) => {
      try {
        const { contents, revision } = await folder.read(name);
        return {
          contents,
          revision,
          data:
            cached?.revision === revision
              ? cached.data
              : await loadCanvas(view, contents),
        };
      } catch (error) {
        setFailedTarget({ name, directory: folder });
        setDrafts(await folder.drafts(name).catch(() => []));
        throw error;
      }
    },
    [],
  );

  const discardCommittedDrafts = useCallback(async (board: OpenCanvas) => {
    const items = [board.draft, board.adoptedDraft];
    board.draft = undefined;
    board.adoptedDraft = undefined;
    for (const draft of items) {
      if (draft) {
        // Failure to clean up a safe copy cannot undo a committed save.
        await board.directory
          .removeDraft(board.name, draft)
          .catch(console.warn);
      }
    }
  }, []);

  const preserveDraft = useCallback(
    async (board: OpenCanvas, contents: string) => {
      if (contents === board.savedContents) {
        await discardCommittedDrafts(board);
        return false;
      }
      if (
        board.draft?.contents !== contents ||
        board.draft.revision !== board.revision
      ) {
        const draft = {
          id: getSession(),
          revision: board.revision,
          updated: Date.now(),
          contents,
        };
        await board.directory.writeDraft(board.name, draft);
        board.draft = draft;
      }
      return true;
    },
    [discardCommittedDrafts, getSession],
  );

  const readyContents = useCallback(
    async (board: OpenCanvas, editor: ExcalidrawImperativeAPI) => {
      const view = getView()!;
      const deadline = Date.now() + IMAGE_WAIT_LIMIT;
      let snapshot = getSnapshot(editor);
      while (hasMissingImages(board, snapshot)) {
        if (Date.now() >= deadline) throw new CanvasImagesPending();
        await new Promise<void>((resolve) => view.setTimeout(resolve, 75));
        snapshot = getSnapshot(editor);
      }
      return serializeSnapshot(board, snapshot);
    },
    [getView],
  );

  const saveActive = useCallback(
    async (
      editor: ExcalidrawImperativeAPI,
      { settle = false, manual = false, initialize = false } = {},
    ) => {
      const board = active.current;
      if (!board) return null;
      do {
        const snapshot = getSnapshot(editor);
        let contents = serializeSnapshot(board, snapshot);
        const initializeFile =
          board.needsInitialWrite && (initialize || manual);
        if (
          (contents !== board.savedContents || initializeFile) &&
          hasMissingImages(board, snapshot)
        ) {
          contents = await readyContents(board, editor);
        }
        if (contents === board.savedContents && !initializeFile) {
          if (
            manual &&
            (await board.directory.read(board.name)).revision !== board.revision
          ) {
            throw new CanvasDirectoryConflict();
          }
          await discardCommittedDrafts(board);
          if (
            settle &&
            serializeSnapshot(board, getSnapshot(editor)) !== contents
          )
            continue;
          break;
        }
        // A full draft protects the new contents if the original file is locked or has changed.
        await preserveDraft(board, contents).catch(console.warn);
        try {
          board.revision = await board.directory.write(
            board.name,
            board.revision,
            contents,
          );
        } catch (failure) {
          await refreshDrafts(board).catch(console.warn);
          throw failure;
        }
        board.savedContents = contents;
        board.needsInitialWrite = false;
        rememberBinding(getView(), board);
        await discardCommittedDrafts(board);
        await refreshDrafts(board).catch(console.warn);
      } while (settle && active.current === board);
      return board;
    },
    [
      discardCommittedDrafts,
      getView,
      preserveDraft,
      readyContents,
      refreshDrafts,
    ],
  );

  const leaveActive = useCallback(
    async (editor: ExcalidrawImperativeAPI) => {
      const board = active.current;
      if (!board) return;
      clearDraftTimer();
      try {
        await saveActive(editor, { settle: true });
      } catch (failure) {
        if (failure instanceof CanvasImagesPending) throw failure;
        // The original remains unchanged on conflict or on a disk error. A switch
        // or close can proceed only after the latest edits have their own durable copy.
        let persisted: boolean;
        do {
          const contents = await readyContents(board, editor);
          persisted = await preserveDraft(board, contents);
          if (serializeSnapshot(board, getSnapshot(editor)) === contents) break;
        } while (active.current === board);
        if (!persisted) throw failure;
        const message = t("labels.canvasDirectoryDraftKept");
        setNotice(message);
        editor.setToast({ message });
      }
    },
    [clearDraftTimer, preserveDraft, readyContents, saveActive],
  );

  const loadIntoEditor = useCallback(
    (editor: ExcalidrawImperativeAPI, name: string, data: LoadedCanvas) => {
      const current =
        editor.getAppState().colorLibrary ?? DEFAULT_COLOR_LIBRARY;
      const colorLibrary = importLibraryColors(
        current,
        data.elements,
        [data.appState.viewBackgroundColor],
        { reviveRemoved: true, legacyFrameTitleColors: false },
      );
      const currentColors = new Set(current.colors);
      const loadedState = {
        gridModeEnabled: data.appState.gridModeEnabled,
        gridSize: data.appState.gridSize,
        gridStep: data.appState.gridStep,
        gridSnapEnabled: data.appState.gridSnapEnabled,
        viewBackgroundColor: data.appState.viewBackgroundColor,
        fixedViewBackgroundColor: data.appState.fixedViewBackgroundColor,
        lockedMultiSelections: data.appState.lockedMultiSelections,
        name: canvasTitle(name),
        fileHandle: null,
        colorLibrary,
        selectedElementIds: {},
        selectedGroupIds: {},
        editingGroupId: null,
        editingTextElement: null,
        selectedLinearElement: null,
      };
      editor.history.clear();
      editor.addFiles(Object.values(data.files));
      editor.updateScene({
        elements: data.elements,
        appState: loadedState,
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      if (data.elements.some((element) => !element.isDeleted)) {
        editor.setViewport({
          target: data.elements,
          fit: "scale-down",
          offsets: { ui: true },
        });
      }
      setAddedColors(
        colorLibrary.colors.filter((color) => !currentColors.has(color)),
      );
    },
    [],
  );

  const activate = useCallback(
    async (
      editor: ExcalidrawImperativeAPI,
      folder: CanvasDirectory,
      name: string,
      contents: string,
      revision: string,
      data: LoadedCanvas,
    ) => {
      const board: OpenCanvas = {
        name,
        revision,
        directory: folder,
        files: data.files,
        savedContents: serializeAsJSON(
          data.elements,
          data.appState,
          data.files,
          "local",
        ),
        needsInitialWrite: !contents.trim(),
      };
      setDrafts([]);
      setActive(board);
      loadIntoEditor(editor, name, data);
      await refreshDrafts(board, contents).catch(console.warn);
    },
    [loadIntoEditor, refreshDrafts, setActive],
  );

  const resume = useCallback(
    (editor: ExcalidrawImperativeAPI) => {
      const view = getView();
      const folder = getDesktopCanvasDirectory(view);
      const binding = view && readBinding(view);
      if (!view || !folder || !binding) return;
      return run(
        async () => {
          if (active.current) return;
          const { name } = binding;
          const { contents, revision, data } = await readCanvas(
            view,
            folder,
            name,
          );
          if (binding.schema !== BINDING_SCHEMA) {
            // Import a legacy cache as a separate, untrusted recovery copy. A
            // missing or incomplete cache is never applied to the disk document.
            const snapshot = getSnapshot(editor);
            if (
              snapshot[1].name === canvasTitle(name) &&
              snapshot[0].some((element) => !element.isDeleted)
            ) {
              const cache = serializeSnapshot(data, snapshot);
              const baseline = serializeAsJSON(
                data.elements,
                data.appState,
                data.files,
                "local",
              );
              if (cache !== baseline) {
                await folder.writeDraft(name, {
                  id: `${getSession()}-legacy`,
                  revision: `legacy-${binding.revision}`,
                  updated: Date.now(),
                  contents: cache,
                });
              }
            }
          }
          await activate(editor, folder, name, contents, revision, data);
        },
        { showBusy: true, notify: true },
      );
    },
    [activate, getSession, getView, readCanvas, run],
  );

  useEffect(() => {
    const view = getView();
    if (!view) return;
    setBrowserSupported(Boolean(view.showDirectoryPicker));
    const desktop = getDesktopCanvasDirectory(view);
    if (desktop) {
      setDirectory(desktop);
      void run(async () => list(desktop));
    }
  }, [getView, list, run]);

  useEffect(() => {
    const view = getView();
    if (!view || !api) return;
    const interval = view.setInterval(() => {
      if (active.current && !closing.current && !intervalQueued.current) {
        intervalQueued.current = true;
        void run(
          async () => {
            await saveActive(api, { initialize: true });
          },
          { notify: true },
        ).finally(() => {
          intervalQueued.current = false;
        });
      }
    }, CANVAS_AUTOSAVE_INTERVAL);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (getDesktopCanvasDirectory(view)) return;
      const board = active.current;
      if (
        board &&
        serializeSnapshot(board, getSnapshot(api)) !== board.savedContents
      ) {
        preventUnload(event);
        void run(async () => leaveActive(api), { notify: true });
      }
    };
    view.addEventListener("beforeunload", beforeUnload);
    return () => {
      view.clearInterval(interval);
      view.removeEventListener("beforeunload", beforeUnload);
      clearDraftTimer();
    };
  }, [api, clearDraftTimer, getView, leaveActive, run, saveActive]);

  const track = useCallback(
    (...snapshot: SceneSnapshot) => {
      const view = getView();
      const board = active.current;
      if (
        !api ||
        !view ||
        !board ||
        snapshot[1].isLoading ||
        draftTimer.current ||
        closing.current
      )
        return;
      const id = view.setTimeout(() => {
        draftTimer.current = null;
        void run(
          async () => {
            if (active.current !== board) return;
            const latest = getSnapshot(api);
            // Keep the last valid draft while an image's payload is still loading.
            if (!hasMissingImages(board, latest)) {
              await preserveDraft(board, serializeSnapshot(board, latest));
            }
          },
          { notify: true },
        );
      }, DRAFT_INTERVAL);
      draftTimer.current = { view, id };
    },
    [api, getView, preserveDraft, run],
  );

  const save = useCallback(
    () =>
      run(
        async () => {
          const board = api && (await saveActive(api, { manual: true }));
          api?.setToast({
            message: board
              ? t("toast.fileSavedToFilename").replace(
                  "{filename}",
                  () => `"${board.name}"`,
                )
              : t("labels.openDirectoryCanvasToSave"),
          });
        },
        { notify: true },
      ),
    [api, run, saveActive],
  );

  useEffect(() => {
    const view = getView();
    if (!view || !api) return;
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
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) void save();
    };
    view.addEventListener("keydown", onKeyDown, true);
    return () => view.removeEventListener("keydown", onKeyDown, true);
  }, [api, getView, save]);

  const open = (name: string) =>
    run(
      async () => {
        const view = getView();
        if (!api || !directory || !view) return;
        const target = await readCanvas(view, directory, name);
        const current = active.current;
        if (current?.name === name && current.revision === target.revision) {
          setFailedTarget(null);
          await refreshDrafts(current, target.contents);
          return;
        }
        setNotice("");
        await leaveActive(api);
        // A slow save of the previous scene must not bind an out-of-date version.
        const latest = await readCanvas(view, directory, name, target);
        const board = active.current;
        if (board) {
          const live = serializeSnapshot(board, getSnapshot(api));
          if (live !== board.savedContents && live !== board.draft?.contents) {
            await leaveActive(api);
          }
        }
        await activate(
          api,
          directory,
          name,
          latest.contents,
          latest.revision,
          latest.data,
        );
      },
      { showBusy: true, notify: true },
    );

  const choose = () =>
    run(
      async () => {
        const view = getView();
        if (!view?.showDirectoryPicker || !api) return;
        const handle = await view.showDirectoryPicker({
          mode: "readwrite",
          id: "excalidraw-canvas-directory",
        });
        await leaveActive(api);
        const folder = getBrowserCanvasDirectory(handle, view);
        await list(folder);
        setActive(null);
        setDirectory(folder);
      },
      { showBusy: true, notify: true },
    );

  const beforeSceneReplace = useCallback(
    () =>
      run(
        async () => {
          if (api) await leaveActive(api);
          setActive(null);
        },
        { showBusy: true, notify: true },
      ),
    [api, leaveActive, run, setActive],
  );

  const closeWindow = useCallback(
    (close: () => Promise<void>) => {
      closing.current ??= run(
        async () => {
          if (api) await leaveActive(api);
          await close();
        },
        { showBusy: true, notify: true },
      ).finally(() => {
        closing.current = null;
      });
      return closing.current;
    },
    [api, leaveActive, run],
  );

  const saveRecoveryCopy = (draft?: CanvasDraft) =>
    run(
      async () => {
        const board = failedTarget ?? active.current;
        if (!board) return;
        const contents =
          draft?.contents ?? (await board.directory.previous(board.name));
        if (contents === null) {
          setNotice(t("labels.canvasDirectoryNoPrevious"));
          return;
        }
        const kind = t(
          draft
            ? "labels.canvasDirectoryDraftSuffix"
            : "labels.canvasDirectoryPreviousSuffix",
        );
        const name = await board.directory.copy(
          recoveryName(board.name, kind),
          contents,
        );
        await list(board.directory);
        setNotice(
          t("toast.fileSavedToFilename").replace(
            "{filename}",
            () => `"${name}"`,
          ),
        );
      },
      { showBusy: true, notify: true },
    );

  const recoverDraft = (draft: CanvasDraft) =>
    run(
      async () => {
        const view = getView();
        const board = active.current;
        if (!api || !view || !board) return;
        const latest = await board.directory.read(board.name);
        if (
          draft.revision !== latest.revision ||
          board.revision !== latest.revision
        ) {
          throw new CanvasDirectoryConflict();
        }
        const data = await loadCanvas(view, draft.contents);
        if (
          serializeSnapshot(board, getSnapshot(api)) !== board.savedContents
        ) {
          setNotice(t("labels.canvasDirectorySaveBeforeRecover"));
          return;
        }
        board.adoptedDraft = draft;
        board.files = data.files;
        loadIntoEditor(api, board.name, data);
        await refreshDrafts(board, latest.contents);
        setNotice(t("labels.canvasDirectoryDraftRestored"));
      },
      { showBusy: true, notify: true },
    );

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
    notice,
    addedColors,
    drafts,
    recoveryFile: failedTarget?.name ?? openName,
    canContinueDraft: !failedTarget,
    choose,
    open,
    save,
    closeWindow,
    resume,
    track,
    hasActive,
    beforeSceneReplace,
    recoverDraft,
    saveRecoveryCopy,
    refresh: () =>
      run(
        async () => {
          if (directory) await list(directory);
          if (failedTarget) {
            setDrafts(await failedTarget.directory.drafts(failedTarget.name));
            return;
          }
          const board = active.current;
          if (board) await refreshDrafts(board);
        },
        { showBusy: true, notify: true },
      ),
  };
};
