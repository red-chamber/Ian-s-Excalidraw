import { DEFAULT_FONT_FAMILY, getLocalFontName } from "@excalidraw/common";

import type { FontFamily } from "@excalidraw/common";

import { STORAGE_KEYS } from "../app_constants";

type LocalFontAccessWindow = Window & {
  queryLocalFonts?: () => Promise<readonly { family: string }[]>;
  __TAURI__?: { core?: { invoke<T>(command: string): Promise<T> } };
};

export const canListSystemFonts = (view: Window) => {
  const { __TAURI__, queryLocalFonts } = view as LocalFontAccessWindow;
  return !!(__TAURI__?.core?.invoke || queryLocalFonts);
};

export const listSystemFonts = async (view: Window) => {
  const local = view as LocalFontAccessWindow;
  const names = local.__TAURI__?.core?.invoke
    ? await local.__TAURI__.core.invoke<string[]>("list_system_fonts")
    : (await local.queryLocalFonts?.())?.map(({ family }) => family) ?? [];
  const unique = new Map<string, string>();
  for (const value of names) {
    const name = value.trim();
    if (name && !name.startsWith("@") && !unique.has(name.toLowerCase())) {
      unique.set(name.toLowerCase(), name);
    }
  }
  return [...unique.values()].sort((left, right) => left.localeCompare(right));
};

export const getStoredTextFont = (storage: Storage): FontFamily | undefined => {
  const stored = storage.getItem(STORAGE_KEYS.LOCAL_STORAGE_TEXT_FONT);
  if (stored === String(DEFAULT_FONT_FAMILY)) {
    return DEFAULT_FONT_FAMILY;
  }
  if (stored && getLocalFontName(stored as FontFamily)) {
    return stored as FontFamily;
  }
  return undefined;
};
