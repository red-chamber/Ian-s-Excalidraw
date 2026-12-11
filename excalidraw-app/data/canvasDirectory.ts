export type CanvasDirectory = {
  list(): Promise<string[]>;
  read(name: string): Promise<{ contents: string; revision: string }>;
  write(name: string, revision: string, contents: string): Promise<string>;
};

export type CanvasDirectoryWindow = Window & {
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
  };
};

export class CanvasDirectoryConflict extends Error {}

const desktopConflict = "This canvas was changed outside the directory panel.";
export const isCanvasDirectoryConflict = (error: unknown) =>
  error instanceof CanvasDirectoryConflict || error === desktopConflict;

export const getBrowserCanvasDirectory = (
  handle: CanvasDirectoryHandle,
): CanvasDirectory => {
  const read = async (name: string) => {
    const fileHandle = await handle.getFileHandle(name);
    const file = await fileHandle.getFile();
    return file.text();
  };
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
      const contents = await read(name);
      return { contents, revision: contents };
    },
    async write(name, expectedRevision, contents) {
      const file = await handle.getFileHandle(name);
      const writable = await file.createWritable();
      try {
        if ((await read(name)) !== expectedRevision) {
          throw new CanvasDirectoryConflict();
        }
        await writable.write(contents);
        await writable.close();
      } catch (error) {
        await writable.abort().catch(() => undefined);
        throw error;
      }
      return contents;
    },
  };
};
