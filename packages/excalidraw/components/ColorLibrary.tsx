import { useState } from "react";

import { applyDarkModeFilter, THEME } from "@excalidraw/common";

import {
  addLibraryColor,
  isProtectedLibraryColor,
  normalizeLibraryColor,
  removeLibraryColor,
  resolveLibraryColor,
  undoLibraryColorRemoval,
} from "../colorLibrary";
import { useUIAppState } from "../context/ui-appState";
import { t } from "../i18n";

import { useExcalidrawSetAppState } from "./App.context";

import type { ColorLibrary } from "../colorLibrary";
import type { AppState } from "../types";

import "./ColorLibrary.scss";

const LibraryColorSwatch = ({
  color,
  selected,
  onClick,
  dark = false,
}: {
  color: string;
  selected: boolean;
  onClick: () => void;
  dark?: boolean;
}) => {
  const label =
    color === "transparent" ? t("labels.transparentFill") : color.toUpperCase();
  return (
    <button
      type="button"
      className="library-color-swatch"
      data-transparent={color === "transparent" || undefined}
      aria-label={label}
      title={label}
      aria-pressed={selected}
      style={{ backgroundColor: applyDarkModeFilter(color, dark) }}
      onClick={onClick}
    />
  );
};

export const LibraryColorPicker = ({
  library,
  color,
  label,
  theme,
  onChange,
  allowTransparent = true,
}: {
  library: ColorLibrary;
  color: string | null;
  label: string;
  theme: AppState["theme"];
  onChange: (color: string) => void;
  allowTransparent?: boolean;
}) => {
  const selected = color === null ? null : resolveLibraryColor(library, color);
  const colors = allowTransparent
    ? ["transparent", ...library.colors]
    : library.colors;
  return (
    <div className="library-color-picker" role="group" aria-label={label}>
      {colors.map((code) => (
        <LibraryColorSwatch
          key={code}
          color={code}
          dark={theme === THEME.DARK}
          selected={selected === code}
          onClick={() => onChange(code)}
        />
      ))}
    </div>
  );
};

export const ColorLibraryPanel = () => {
  const { colorLibrary } = useUIAppState();
  const setAppState = useExcalidrawSetAppState();
  const [selected, setSelected] = useState<string | null>(null);
  const [input, setInput] = useState("#000000");
  const draft = /^#?(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(input.trim())
    ? normalizeLibraryColor(input)
    : null;
  if (!colorLibrary) {
    return null;
  }
  const selectedColor =
    selected && colorLibrary.colors.includes(selected) ? selected : null;
  const recentlyRemoved = colorLibrary.recentlyRemoved ?? [];

  return (
    <section className="color-library" aria-label={t("labels.colorLibrary")}>
      <h3>{t("labels.colorLibrary")}</h3>
      <div className="color-library__swatches">
        {colorLibrary.colors.map((color) => (
          <LibraryColorSwatch
            key={color}
            color={color}
            selected={color === selectedColor}
            onClick={() => setSelected(color)}
          />
        ))}
      </div>
      <form
        className="color-library__add"
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft) {
            return;
          }
          setAppState((state) => {
            const library = state.colorLibrary;
            if (!library || library.colors.includes(draft)) {
              return null;
            }
            return {
              colorLibrary: addLibraryColor(library, draft),
            };
          });
          setInput(draft);
          setSelected(draft);
        }}
      >
        <input
          aria-label={t("labels.colorCode")}
          placeholder="#RRGGBB"
          value={input}
          onChange={(event) => setInput(event.currentTarget.value)}
        />
        <input
          type="color"
          aria-label={t("labels.adjustColor")}
          value={draft?.slice(0, 7) ?? "#000000"}
          onChange={(event) => setInput(event.currentTarget.value)}
        />
        <button
          type="submit"
          disabled={!draft || colorLibrary.colors.includes(draft)}
        >
          {t("labels.addLibraryColor")}
        </button>
      </form>
      <div className="color-library__actions">
        <button
          type="button"
          disabled={!selectedColor || isProtectedLibraryColor(selectedColor)}
          onClick={() => {
            if (!selectedColor || isProtectedLibraryColor(selectedColor)) {
              return;
            }
            setAppState((state) => {
              const library = state.colorLibrary;
              if (!library) {
                return null;
              }
              const colorLibrary = removeLibraryColor(library, selectedColor);
              if (colorLibrary === library) {
                return null;
              }
              const availableInk = (color: string) =>
                resolveLibraryColor(colorLibrary, color) === "transparent"
                  ? colorLibrary.colors[0] ?? "transparent"
                  : color;
              return {
                colorLibrary,
                currentItemStrokeColor: availableInk(
                  state.currentItemStrokeColor,
                ),
                currentItemStickynoteStrokeColor: availableInk(
                  state.currentItemStickynoteStrokeColor,
                ),
                currentItemStickynoteBackgroundColor: availableInk(
                  state.currentItemStickynoteBackgroundColor,
                ),
                currentItemBackgroundColor: resolveLibraryColor(
                  colorLibrary,
                  state.currentItemBackgroundColor,
                ),
              };
            });
            setSelected(null);
          }}
        >
          {t("labels.removeLibraryColor")}
        </button>
        <button
          type="button"
          className="color-library__undo"
          disabled={!recentlyRemoved.length}
          onClick={() =>
            setAppState(({ colorLibrary: library }) => {
              if (!library) {
                return null;
              }
              const restored = undoLibraryColorRemoval(library);
              return restored === library ? null : { colorLibrary: restored };
            })
          }
        >
          {t("labels.undoRemoveLibraryColor")}
          {[...recentlyRemoved].reverse().map((color) => (
            <span
              key={color}
              className="color-library__deleted-swatch"
              aria-hidden="true"
              title={color.toUpperCase()}
              style={{ backgroundColor: color }}
            />
          ))}
        </button>
      </div>
    </section>
  );
};
