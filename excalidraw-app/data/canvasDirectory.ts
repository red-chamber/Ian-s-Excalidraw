export type CanvasDraft = {
  id: string;
  revision: string;
  updated: number;
  contents: string;
};

export type CanvasDirectory = {
  list(): Promise<string[]>;
  read(name: string): Promise<{ contents: string; revision: string }>;
  write(name: string, revision: string, contents: string): Promise<string>;
  drafts(name: string): Promise<CanvasDraft[]>;
  writeDraft(name: string, draft: CanvasDraft): Promise<void>;
  removeDraft(name: string, draft: CanvasDraft): Promise<void>;
  previous(name: string): Promise<string | null>;
  copy(name: string, contents: string): Promise<string>;
};

export type CanvasDirectoryWindow = Window &
  typeof globalThis & {
    __TAURI__?: {
      core?: {
        invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
      };
    };
    showDirectoryPicker?: (options: {
      mode: "readwrite";
      id: string;
    }) => Promise<CanvasDirectoryHandle>;
  };

type CanvasDirectoryHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
};

export const getDesktopCanvasDirectory = (
  view: CanvasDirectoryWindow | null | undefined,
): CanvasDirectory | null => {
  const core = view?.__TAURI__?.core;
  if (!core) {
    return null;
  }
  return {
    list: () => core.invoke<string[]>("list_directory_canvases"),
    async read(name) {
      const [contents, revision] = await core.invoke<[string, string]>(
        "read_directory_canvas",
        { name },
      );
      return { contents, revision };
    },
    write: (name, expectedRevision, contents) =>
      core.invoke<string>("write_directory_canvas", {
        name,
        expectedRevision,
        contents,
      }),
    async drafts(name) {
      const entries = await core.invoke<[string, string, number, string][]>(
        "read_directory_drafts",
        { name },
      );
      return entries.map(([id, revision, updated, contents]) => ({
        id,
        revision,
        updated,
        contents,
      }));
    },
    writeDraft: (name, { id, revision, contents }) =>
      core.invoke<void>("write_directory_draft", {
        name,
        id,
        baseRevision: revision,
        contents,
      }),
    removeDraft: (name, { id, revision, contents }) =>
      core.invoke<void>("remove_directory_draft", {
        name,
        id,
        baseRevision: revision,
        expectedContents: contents,
      }),
    previous: (name) =>
      core.invoke<string | null>("read_directory_previous", { name }),
    copy: (name, contents) =>
      core.invoke<string>("copy_directory_recovery", { name, contents }),
  };
};

export class CanvasDirectoryConflict extends Error {}

const desktopConflict = "This canvas was changed outside the directory panel.";
export const isCanvasDirectoryConflict = (error: unknown) =>
  error instanceof CanvasDirectoryConflict || error === desktopConflict;

const recoveryFolder = ".excalidraw-recovery";
const isNotFound = (error: unknown) =>
  error instanceof Error && error.name === "NotFoundError";

const readFile = async (folder: FileSystemDirectoryHandle, name: string) =>
  (await (await folder.getFileHandle(name)).getFile()).text();

const createWritable = (file: FileSystemFileHandle) =>
  file.createWritable({ mode: "exclusive" } as FileSystemCreateWritableOptions);

const writeFile = async (
  folder: FileSystemDirectoryHandle,
  name: string,
  contents: string,
) => {
  const stream = await createWritable(
    await folder.getFileHandle(name, { create: true }),
  );
  try {
    await stream.write(contents);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => undefined);
    throw error;
  }
};

export const getBrowserCanvasDirectory = (
  handle: CanvasDirectoryHandle,
  view: Pick<CanvasDirectoryWindow, "crypto" | "navigator" | "TextEncoder">,
): CanvasDirectory => {
  const revision = async (contents: string) => {
    const bytes = new view.TextEncoder().encode(contents);
    const digest = await view.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  };
  const withLock = async <T>(action: () => Promise<T>): Promise<T> =>
    view.navigator.locks
      ? await view.navigator.locks.request(
          `excalidraw-directory:${handle.name}`,
          action,
        )
      : action();
  const recovery = async (branch: string, create: boolean, name?: string) => {
    const folder = await (
      await handle.getDirectoryHandle(recoveryFolder, { create })
    ).getDirectoryHandle(branch, { create });
    return (
      name ? await folder.getDirectoryHandle(name, { create }) : folder
    ) as CanvasDirectoryHandle;
  };
  const draftFilename = ({ id, revision: base }: CanvasDraft) =>
    `${id}.${base}.excalidraw`;
  const backupName = (base: string) => `${base}.excalidraw`;
  const isBackup = (name: string) => /^[\da-f]{64}\.excalidraw$/.test(name);
  return {
    async list() {
      const files = [];
      for await (const entry of handle.values()) {
        if (
          entry.kind === "file" &&
          /^(?!\.).+\.excalidraw$/i.test(entry.name)
        ) {
          files.push(entry.name);
        }
      }
      return files;
    },
    async read(name) {
      const contents = await readFile(handle, name);
      return { contents, revision: await revision(contents) };
    },
    write: (name, expectedRevision, contents) =>
      withLock(async () => {
        const previous = await readFile(handle, name);
        if ((await revision(previous)) !== expectedRevision) {
          throw new CanvasDirectoryConflict();
        }
        if (previous === contents) {
          return expectedRevision;
        }
        const backups = await recovery("previous", true, name);
        const backup = backupName(expectedRevision);
        const writable = await createWritable(await handle.getFileHandle(name));
        try {
          await writeFile(backups, backup, previous);
          await writable.write(contents);
          if ((await readFile(handle, name)) !== previous) {
            throw new CanvasDirectoryConflict();
          }
          await writable.close();
        } catch (error) {
          await writable.abort().catch(() => undefined);
          throw error;
        }
        try {
          for await (const entry of backups.values()) {
            if (
              entry.kind === "file" &&
              entry.name !== backup &&
              isBackup(entry.name)
            ) {
              await backups.removeEntry(entry.name);
            }
          }
        } catch (error) {
          console.warn(error);
        }
        return revision(contents);
      }),
    async drafts(name) {
      try {
        const folder = await recovery("drafts", false, name);
        const drafts: CanvasDraft[] = [];
        for await (const entry of folder.values()) {
          const match = /^([\w-]+)\.([\w-]+)\.excalidraw$/.exec(entry.name);
          if (entry.kind === "file" && match) {
            const file = await (entry as FileSystemFileHandle).getFile();
            drafts.push({
              id: match[1],
              revision: match[2],
              updated: file.lastModified,
              contents: await file.text(),
            });
          }
        }
        return drafts.sort((a, b) => b.updated - a.updated);
      } catch (error) {
        if (!isNotFound(error)) {
          throw error;
        }
        return [];
      }
    },
    writeDraft: (name, draft) =>
      withLock(async () =>
        writeFile(
          await recovery("drafts", true, name),
          draftFilename(draft),
          draft.contents,
        ),
      ),
    removeDraft: (name, draft) =>
      withLock(async () => {
        try {
          const folder = await recovery("drafts", false, name);
          const filename = draftFilename(draft);
          if ((await readFile(folder, filename)) === draft.contents) {
            await folder.removeEntry(filename);
          }
        } catch (error) {
          if (!isNotFound(error)) {
            throw error;
          }
        }
      }),
    async previous(name) {
      try {
        const folder = await recovery("previous", false, name);
        const current = backupName(
          await revision(await readFile(handle, name)),
        );
        const previousFiles: File[] = [];
        for await (const entry of folder.values()) {
          if (
            entry.kind === "file" &&
            entry.name !== current &&
            isBackup(entry.name)
          ) {
            previousFiles.push(await (entry as FileSystemFileHandle).getFile());
          }
        }
        return (
          previousFiles
            .sort((a, b) => b.lastModified - a.lastModified)[0]
            ?.text() ?? null
        );
      } catch (error) {
        if (!isNotFound(error)) {
          throw error;
        }
        return null;
      }
    },
    copy: (name, contents) =>
      withLock(async () => {
        const stem = name.replace(/\.excalidraw$/i, "");
        for (let index = 1; ; index++) {
          const candidate =
            index === 1 ? name : `${stem} (${index}).excalidraw`;
          try {
            await handle.getFileHandle(candidate);
          } catch (error) {
            if (!isNotFound(error)) {
              throw error;
            }
            await writeFile(handle, candidate, contents);
            return candidate;
          }
        }
      }),
  };
};
