import { memo, useRef, useState } from "react";

import { applyDarkModeFilter, isColorDark, THEME } from "@excalidraw/common";

import { resolveLibraryColor } from "../colorLibrary";
import { useI18n } from "../i18n";
import { getTextFormatKey } from "../textFormatLibrary";

import { useExcalidrawSetAppState } from "./App.context";
import { TrashIcon } from "./icons";

import "./TextFormatLibrary.scss";

import type { UIAppState } from "../types";

export const TextFormatLibraryPanel = memo(
  ({
    textFormatLibrary,
    colorLibrary,
    theme,
  }: Pick<UIAppState, "textFormatLibrary" | "colorLibrary" | "theme">) => {
    const { t } = useI18n();
    const setAppState = useExcalidrawSetAppState();
    const draggedPreset = useRef<string | null>(null);
    const [dropTarget, setDropTarget] = useState<string | null>(null);

    const movePreset = (from: string, to: string) => {
      setAppState(({ textFormatLibrary }) => {
        const source = textFormatLibrary.findIndex(
          (preset) => getTextFormatKey(preset) === from,
        );
        const target = textFormatLibrary.findIndex(
          (preset) => getTextFormatKey(preset) === to,
        );
        if (source < 0 || target < 0 || source === target) {
          return null;
        }
        const next = [...textFormatLibrary];
        const [preset] = next.splice(source, 1);
        next.splice(target, 0, preset);
        return { textFormatLibrary: next };
      });
    };

    const endDrag = () => {
      draggedPreset.current = null;
      setDropTarget(null);
    };

    return (
      <section
        className="text-format-library"
        aria-label={t("labels.textFormatLibrary")}
      >
        <h3>{t("labels.textFormatLibrary")}</h3>
        {textFormatLibrary.length === 0 ? (
          <p>{t("labels.textFormatLibraryEmpty")}</p>
        ) : (
          <ol>
            {textFormatLibrary.map((preset, index) => {
              const key = getTextFormatKey(preset);
              const color = applyDarkModeFilter(
                resolveLibraryColor(colorLibrary, preset.color),
                theme === THEME.DARK,
              );
              const reorderLabel = t("labels.reorderTextFormat", {
                index: String(index + 1),
              });
              const removeLabel = t("labels.removeTextFormat", {
                index: String(index + 1),
              });
              return (
                <li
                  key={key}
                  aria-current={index === 0 || undefined}
                  data-drop-target={dropTarget === key || undefined}
                  onDragOver={(event) => {
                    if (draggedPreset.current !== null) {
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = "move";
                      setDropTarget(draggedPreset.current === key ? null : key);
                    }
                  }}
                  onDrop={(event) => {
                    const source = draggedPreset.current;
                    if (source !== null) {
                      event.preventDefault();
                      event.stopPropagation();
                      movePreset(source, key);
                      endDrag();
                    }
                  }}
                >
                  <button
                    type="button"
                    className="text-format-library__handle"
                    draggable={textFormatLibrary.length > 1}
                    disabled={textFormatLibrary.length === 1}
                    aria-label={reorderLabel}
                    title={reorderLabel}
                    onDragStart={(event) => {
                      event.stopPropagation();
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData(
                        "application/x-excalidraw-text-format",
                        key,
                      );
                      draggedPreset.current = key;
                    }}
                    onDragEnd={endDrag}
                    onKeyDown={(event) => {
                      if (
                        event.key !== "ArrowUp" &&
                        event.key !== "ArrowDown"
                      ) {
                        return;
                      }
                      event.preventDefault();
                      event.stopPropagation();
                      const next =
                        textFormatLibrary[
                          index + (event.key === "ArrowUp" ? -1 : 1)
                        ];
                      if (next) {
                        movePreset(key, getTextFormatKey(next));
                      }
                    }}
                  >
                    ⠿
                  </button>
                  <span
                    className="text-format-library__sample"
                    title={preset.color.toUpperCase()}
                    data-transparent={color === "transparent" || undefined}
                    style={{
                      color,
                      backgroundColor: isColorDark(color) ? "#fff" : "#1b1b1f",
                      fontSize: Math.min(22, Math.max(12, preset.fontSize)),
                      fontWeight: preset.bold ? "bold" : "normal",
                      fontStyle: preset.italic ? "italic" : "normal",
                    }}
                  >
                    {t("labels.textFormatSample")}
                  </span>
                  <span className="text-format-library__details">
                    {preset.fontSize} px
                    {index === 0 && <span>{t("labels.activeTextFormat")}</span>}
                  </span>
                  <button
                    type="button"
                    title={removeLabel}
                    aria-label={removeLabel}
                    onClick={() =>
                      setAppState(({ textFormatLibrary }) => ({
                        textFormatLibrary: textFormatLibrary.filter(
                          (item) => getTextFormatKey(item) !== key,
                        ),
                      }))
                    }
                  >
                    {TrashIcon}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    );
  },
);
