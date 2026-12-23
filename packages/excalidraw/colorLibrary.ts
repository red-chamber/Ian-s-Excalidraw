import {
  COLOR_PALETTE,
  FRAME_STYLE,
  applyDarkModeFilter,
  colorToHex,
  isColorDark,
} from "@excalidraw/common";

import { hasFixedTextInk, isTextElement } from "@excalidraw/element";

import type { ExcalidrawElement } from "@excalidraw/element/types";

export type ColorLibrary = Readonly<{
  colors: readonly string[];
  removed: readonly string[];
  recentlyRemoved?: readonly string[];
}>;

const MAX_UNDOABLE_REMOVALS = 2;

export const LIBRARY_BLACK = "#000000";
export const isProtectedLibraryColor = (color: string) =>
  color === LIBRARY_BLACK || color === COLOR_PALETTE.white;

export const DEFAULT_COLOR_LIBRARY: ColorLibrary = {
  colors: [
    LIBRARY_BLACK,
    COLOR_PALETTE.white,
    COLOR_PALETTE.red[4],
    COLOR_PALETTE.orange[3],
    "#ffdf6b",
    COLOR_PALETTE.green[4],
    COLOR_PALETTE.blue[4],
  ],
  removed: [],
  recentlyRemoved: [],
};

export const normalizeLibraryColor = (value: string): string | null => {
  const color = colorToHex(value.trim());
  return color?.length === 9 && color.endsWith("00") ? null : color;
};

const restoreColors = (value: unknown) =>
  Array.isArray(value)
    ? Array.from(
        new Set(
          value.flatMap((color) => {
            const normalized =
              typeof color === "string" && normalizeLibraryColor(color);
            return normalized ? [normalized] : [];
          }),
        ),
      )
    : [];

export const restoreColorLibrary = (
  value: ColorLibrary | null | undefined,
): ColorLibrary | null => {
  if (!Array.isArray(value?.colors)) {
    return null;
  }
  const colors = Array.from(
    new Set([
      ...restoreColors(value.colors),
      LIBRARY_BLACK,
      COLOR_PALETTE.white,
    ]),
  );
  const included = new Set(colors);
  const removed = restoreColors(value.removed).filter(
    (color) => !included.has(color),
  );
  const deleted = new Set(removed);
  return {
    colors,
    removed,
    recentlyRemoved: restoreColors(value.recentlyRemoved ?? removed)
      .filter((color) => deleted.has(color))
      .slice(-MAX_UNDOABLE_REMOVALS),
  };
};

export const addLibraryColor = (
  library: ColorLibrary,
  color: string,
): ColorLibrary =>
  library.colors.includes(color)
    ? library
    : {
        colors: [...library.colors, color],
        removed: library.removed.filter((deleted) => deleted !== color),
        recentlyRemoved: (library.recentlyRemoved ?? []).filter(
          (deleted) => deleted !== color,
        ),
      };

export const removeLibraryColor = (
  library: ColorLibrary,
  color: string,
): ColorLibrary =>
  isProtectedLibraryColor(color) || !library.colors.includes(color)
    ? library
    : {
        colors: library.colors.filter((swatch) => swatch !== color),
        removed: [...library.removed, color],
        recentlyRemoved: [...(library.recentlyRemoved ?? []), color].slice(
          -MAX_UNDOABLE_REMOVALS,
        ),
      };

export const undoLibraryColorRemoval = (
  library: ColorLibrary,
): ColorLibrary => {
  const color = library.recentlyRemoved?.at(-1);
  return color ? addLibraryColor(library, color) : library;
};

const lookups = new WeakMap<
  ColorLibrary,
  { allowed: Set<string>; resolved: Map<string, string> }
>();

export const resolveLibraryColor = (
  library: ColorLibrary | null,
  value: string,
) => {
  if (!library || value === "transparent" || isProtectedLibraryColor(value)) {
    return value;
  }
  let lookup = lookups.get(library);
  if (!lookup) {
    lookup = { allowed: new Set(library.colors), resolved: new Map() };
    lookups.set(library, lookup);
  }
  if (lookup.allowed.has(value)) {
    return value;
  }
  const cached = lookup.resolved.get(value);
  if (cached !== undefined) {
    return cached;
  }
  const normalized = normalizeLibraryColor(value);
  const result =
    normalized && lookup.allowed.has(normalized) ? normalized : "transparent";
  lookup.resolved.set(value, result);
  return result;
};

export const canUseLibraryColor = (
  library: ColorLibrary | null,
  value: string,
) =>
  value === "transparent" ||
  resolveLibraryColor(library, value) !== "transparent";

export const getDefaultShapeTextColor = (
  library: ColorLibrary | null,
  value: unknown,
) => {
  const color = typeof value === "string" && normalizeLibraryColor(value);
  return color && canUseLibraryColor(library, color) ? color : LIBRARY_BLACK;
};

export const getFrameTitleStyle = (
  element: ExcalidrawElement,
  linked?: { colorLibrary: ColorLibrary | null; dark: boolean },
) => {
  const style = element.customData?.frameTitleStyle;
  if (element.type !== "frame" || (!style && !linked)) {
    return null;
  }
  const backgroundColor = linked
    ? applyDarkModeFilter(
        resolveLibraryColor(linked.colorLibrary, element.strokeColor),
        linked.dark && element.customData?.preserveColors !== true,
      )
    : typeof style?.backgroundColor === "string"
    ? normalizeLibraryColor(style.backgroundColor)
    : null;
  return {
    fontSize: linked
      ? FRAME_STYLE.linkedNameFontSize
      : typeof style?.fontSize === "number" &&
        style.fontSize >= 1 &&
        style.fontSize <= 100
      ? style.fontSize
      : FRAME_STYLE.nameFontSize,
    color: linked
      ? LIBRARY_BLACK
      : typeof style?.color === "string"
      ? normalizeLibraryColor(style.color)
      : null,
    backgroundColor,
    outlineWidth:
      linked && backgroundColor && isColorDark(backgroundColor, 90) ? 1.5 : 0,
    paddingX: 8,
    paddingY: 4,
    borderRadius: 4,
  };
};

const projectedElements = new WeakMap<
  ExcalidrawElement,
  { library: ColorLibrary; versionNonce: number; element: ExcalidrawElement }
>();

/** Keep original scene colors so adding a deleted swatch can restore its uses. */
export const getElementWithLibraryColors = <T extends ExcalidrawElement>(
  element: T,
  library: ColorLibrary | null,
): T => {
  if (!library) {
    return element;
  }
  const cached = projectedElements.get(element);
  if (
    cached?.library === library &&
    cached.versionNonce === element.versionNonce
  ) {
    return cached.element as T;
  }
  const strokeColor = hasFixedTextInk(element)
    ? LIBRARY_BLACK
    : resolveLibraryColor(library, element.strokeColor);
  const backgroundColor = resolveLibraryColor(library, element.backgroundColor);
  const styles = isTextElement(element) ? element.textStyles : undefined;
  const colorChanged = styles?.some(
    ({ color }) => color && resolveLibraryColor(library, color) !== color,
  );
  const projected =
    strokeColor === element.strokeColor &&
    backgroundColor === element.backgroundColor &&
    !colorChanged
      ? element
      : {
          ...element,
          strokeColor,
          backgroundColor,
          ...(colorChanged && {
            textStyles: styles?.map((style) =>
              style.color
                ? { ...style, color: resolveLibraryColor(library, style.color) }
                : style,
            ),
          }),
        };
  projectedElements.set(element, {
    library,
    versionNonce: element.versionNonce,
    element: projected,
  });
  return projected;
};

export const importLibraryColors = (
  library: ColorLibrary,
  elements: readonly ExcalidrawElement[],
  otherColors: readonly string[] = [],
  { reviveRemoved = false, legacyFrameTitleColors = true } = {},
): ColorLibrary => {
  const seen = new Set(library.colors);
  if (!reviveRemoved) {
    library.removed.forEach((color) => seen.add(color));
  }
  const added: string[] = [];
  const add = (value: string) => {
    const color = normalizeLibraryColor(value);
    if (color && !seen.has(color)) {
      seen.add(color);
      added.push(color);
    }
  };
  otherColors.forEach(add);
  for (const element of elements) {
    if (!element.isDeleted) {
      if (!hasFixedTextInk(element)) {
        add(element.strokeColor);
      }
      add(element.backgroundColor);
      const titleStyle = legacyFrameTitleColors
        ? getFrameTitleStyle(element)
        : null;
      if (titleStyle?.backgroundColor) {
        add(titleStyle.backgroundColor);
      }
      if (titleStyle?.color) {
        add(titleStyle.color);
      }
      if (isTextElement(element)) {
        for (const { color } of element.textStyles ?? []) {
          if (color) {
            add(color);
          }
        }
      }
    }
  }
  if (!added.length) {
    return library;
  }
  return {
    ...library,
    colors: [...library.colors, ...added],
    ...(reviveRemoved && {
      removed: library.removed.filter((color) => !seen.has(color)),
      recentlyRemoved: (library.recentlyRemoved ?? []).filter(
        (color) => !seen.has(color),
      ),
    }),
  };
};
