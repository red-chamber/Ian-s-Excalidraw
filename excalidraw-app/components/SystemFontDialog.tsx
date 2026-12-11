import {
  DEFAULT_FONT_FAMILY,
  getLocalFontName,
  localFontFamily,
} from "@excalidraw/common";
import { useApp } from "@excalidraw/excalidraw/components/App.context";
import { Dialog } from "@excalidraw/excalidraw/components/Dialog";
import { FilledButton } from "@excalidraw/excalidraw/components/FilledButton";
import { useI18n } from "@excalidraw/excalidraw/i18n";
import { useState } from "react";

import type { FontFamily } from "@excalidraw/common";

import { canListSystemFonts, listSystemFonts } from "../data/systemFonts";

import "./SystemFontDialog.scss";

const cachedFontLists = new WeakMap<Window, string[]>();

export const SystemFontDialog = ({
  current,
  onChange,
  onClose,
}: {
  current?: FontFamily;
  onChange: (family: FontFamily) => void;
  onClose: () => void;
}) => {
  const { ownerWindow } = useApp();
  const { t } = useI18n();
  const [names, setNames] = useState(
    () => cachedFontLists.get(ownerWindow) ?? [],
  );
  const [selection, setSelection] = useState(current);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const supported = canListSystemFonts(ownerWindow);
  const selectedName =
    selection === undefined ? null : getLocalFontName(selection);

  const load = async () => {
    setLoading(true);
    setError(false);
    try {
      const list = await listSystemFonts(ownerWindow);
      cachedFontLists.set(ownerWindow, list);
      setNames(list);
      setError(list.length === 0);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      title={t("labels.globalTextFont")}
      size="small"
      onCloseRequest={onClose}
    >
      <div className="SystemFontDialog">
        <label>
          {t("labels.fontFamily")}
          <select
            className="dropdown-select"
            value={selection ?? ""}
            onChange={(event) => {
              const { value } = event.currentTarget;
              setSelection(
                value === String(DEFAULT_FONT_FAMILY)
                  ? DEFAULT_FONT_FAMILY
                  : (value as FontFamily),
              );
            }}
          >
            <option value="" disabled>
              {t("labels.selectTextFont")}
            </option>
            <option value={DEFAULT_FONT_FAMILY}>Excalifont</option>
            {selectedName && !names.includes(selectedName) && (
              <option value={selection}>{selectedName}</option>
            )}
            {names.map((name) => (
              <option key={name} value={localFontFamily(name)}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {supported && (
          <FilledButton onClick={() => void load()} disabled={loading}>
            {t(
              loading ? "labels.loadingSystemFonts" : "labels.loadSystemFonts",
            )}
          </FilledButton>
        )}
        {(!supported || error) && (
          <p role="status">
            {t(
              supported
                ? "labels.systemFontsFailed"
                : "labels.systemFontsUnavailable",
            )}
          </p>
        )}
        <FilledButton
          onClick={() => {
            if (selection !== undefined) {
              onChange(selection);
              onClose();
            }
          }}
          disabled={selection === undefined}
        >
          {t("buttons.done")}
        </FilledButton>
      </div>
    </Dialog>
  );
};
