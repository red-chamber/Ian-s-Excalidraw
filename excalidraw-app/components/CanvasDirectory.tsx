import { t } from "@excalidraw/excalidraw/i18n";
import { LoadIcon } from "@excalidraw/excalidraw/components/icons";
import { getShortcutKey } from "@excalidraw/excalidraw/shortcut";
import { isDarwin } from "@excalidraw/common";
import { useId } from "react";

import type { useCanvasDirectory } from "../useCanvasDirectory";

import "./CanvasDirectory.scss";

export const CanvasDirectoryPanel = ({
  directory,
}: {
  directory: ReturnType<typeof useCanvasDirectory>;
}) => {
  const contentId = useId();
  const toggleLabel = directory.collapsed
    ? t("labels.expandCanvasDirectory")
    : t("labels.collapseCanvasDirectory");

  return (
    <aside
      className="canvas-directory"
      aria-label={t("labels.canvasDirectory")}
    >
      <button
        type="button"
        className="canvas-directory__toggle"
        aria-label={toggleLabel}
        title={toggleLabel}
        aria-expanded={!directory.collapsed}
        aria-controls={directory.collapsed ? undefined : contentId}
        onClick={() => directory.setCollapsed(!directory.collapsed)}
      >
        {LoadIcon}
      </button>
      {!directory.collapsed && (
        <div
          id={contentId}
          className="canvas-directory__content"
          aria-busy={directory.busy}
        >
          {!directory.connected ? (
            directory.browserSupported ? (
              <button
                type="button"
                disabled={directory.busy}
                onClick={directory.choose}
              >
                {t("labels.chooseCanvasDirectory")}
              </button>
            ) : (
              <p>{t("labels.canvasDirectoryUnavailable")}</p>
            )
          ) : (
            <>
              <div className="canvas-directory__actions">
                <button
                  type="button"
                  disabled={directory.busy}
                  onClick={directory.refresh}
                >
                  {t("labels.refreshCanvasDirectory")}
                </button>
                <button
                  type="button"
                  disabled={!directory.openName}
                  aria-keyshortcuts={isDarwin ? "Meta+S" : "Control+S"}
                  title={`${t("labels.saveDirectoryCanvas")} (${getShortcutKey(
                    "CtrlOrCmd+S",
                  )})`}
                  onClick={directory.save}
                >
                  {t("labels.saveDirectoryCanvas")}
                </button>
              </div>
              {directory.names.length === 0 && (
                <p>{t("labels.emptyCanvasDirectory")}</p>
              )}
              <ul className="canvas-directory__files">
                {directory.names.map((name) => (
                  <li key={name}>
                    <button
                      type="button"
                      title={name}
                      aria-current={
                        name === directory.openName ? "page" : undefined
                      }
                      disabled={directory.busy}
                      onClick={() => directory.open(name)}
                    >
                      {name.replace(/\.excalidraw$/i, "")}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {directory.error && <p role="alert">{directory.error}</p>}
          {directory.notice && <p role="status">{directory.notice}</p>}
          {directory.recoveryFile && (
            <details className="canvas-directory__recovery">
              <summary>
                {t("labels.canvasDirectoryRecovery")}
                {!directory.canContinueDraft && ` · ${directory.recoveryFile}`}
                {directory.drafts.length > 0 && ` (${directory.drafts.length})`}
              </summary>
              <button
                disabled={directory.busy}
                onClick={() => directory.saveRecoveryCopy()}
              >
                {t("labels.canvasDirectoryCopyPrevious")}
              </button>
              {directory.drafts.map((draft) => (
                <div key={`${draft.id}.${draft.revision}`}>
                  <p>{new Date(draft.updated).toLocaleString()}</p>
                  <div className="canvas-directory__actions">
                    <button
                      disabled={directory.busy || !directory.canContinueDraft}
                      onClick={() => directory.recoverDraft(draft)}
                    >
                      {t("labels.canvasDirectoryContinueDraft")}
                    </button>
                    <button
                      disabled={directory.busy}
                      onClick={() => directory.saveRecoveryCopy(draft)}
                    >
                      {t("labels.canvasDirectoryCopyDraft")}
                    </button>
                  </div>
                </div>
              ))}
            </details>
          )}
          {directory.addedColors.length > 0 && (
            <div className="canvas-directory__notice" role="status">
              <p>{t("labels.canvasDirectoryAddedColors")}</p>
              <div className="canvas-directory__colors">
                {directory.addedColors.map((color) => (
                  <code key={color}>{color.toUpperCase()}</code>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
