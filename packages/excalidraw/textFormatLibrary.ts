import type { TextStyle } from "@excalidraw/element";

import { normalizeLibraryColor } from "./colorLibrary";

export type TextFormatPreset = Required<TextStyle>;

const MAX_TEXT_FORMATS = 7;

export const getTextFormatKey = ({
  fontSize,
  bold,
  italic,
  color,
}: TextFormatPreset) => `${fontSize}:${bold}:${italic}:${color}`;

const normalizePreset = (value: unknown): TextFormatPreset | null => {
  if (!value || typeof value !== "object") {
    return null;
  }
  const { fontSize, bold, italic, color } = value as Partial<TextFormatPreset>;
  const normalizedColor =
    color === "transparent"
      ? color
      : typeof color === "string" && normalizeLibraryColor(color);
  if (
    typeof fontSize !== "number" ||
    !Number.isFinite(fontSize) ||
    fontSize <= 0 ||
    typeof bold !== "boolean" ||
    typeof italic !== "boolean" ||
    !normalizedColor
  ) {
    return null;
  }
  return { fontSize, bold, italic, color: normalizedColor };
};

export const restoreTextFormatLibrary = (
  value: unknown,
): readonly TextFormatPreset[] => {
  const presets = new Map<string, TextFormatPreset>();
  if (Array.isArray(value)) {
    for (const item of value) {
      const preset = normalizePreset(item);
      if (!preset) {
        continue;
      }
      presets.set(getTextFormatKey(preset), preset);
      if (presets.size === MAX_TEXT_FORMATS) {
        break;
      }
    }
  }
  return [...presets.values()];
};

export const rememberTextFormat = (
  library: readonly TextFormatPreset[],
  value: TextFormatPreset,
): readonly TextFormatPreset[] => {
  const preset = normalizePreset(value);
  if (!preset) {
    return library;
  }
  const key = getTextFormatKey(preset);
  return [
    preset,
    ...library.filter((item) => getTextFormatKey(item) !== key),
  ].slice(0, MAX_TEXT_FORMATS);
};
