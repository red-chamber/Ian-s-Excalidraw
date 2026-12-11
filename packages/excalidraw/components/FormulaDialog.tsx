import { useCallback, useEffect, useState } from "react";
import { nanoid } from "nanoid";

import { MIME_TYPES } from "@excalidraw/common";
import {
  getUncroppedWidthAndHeight,
  newElementWith,
  updateBoundElements,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/history";

import type { BinaryFileData, FileId } from "@excalidraw/element/types";

import { dataURLToString } from "../data/blob";
import { getEditableFormula, getFormulaSvgSize } from "../data/formula";
import { t } from "../i18n";

import { useApp } from "./App.context";
import { Dialog } from "./Dialog";
import { FilledButton } from "./FilledButton";

import "./FormulaDialog.scss";

import type { renderFormula } from "../data/formulaRenderer";

type Formula = NonNullable<ReturnType<typeof getEditableFormula>>;
type RenderedFormula = Awaited<ReturnType<typeof renderFormula>>;
type Preview =
  | { source: string; result: RenderedFormula }
  | { source: string; error: string };

const getStoredSvgSize = (file: BinaryFileData | undefined) => {
  if (file?.mimeType !== MIME_TYPES.svg) {
    return null;
  }
  try {
    return getFormulaSvgSize(dataURLToString(file.dataURL));
  } catch {
    return null;
  }
};

const FormulaEditor = ({ initialFormula }: { initialFormula: Formula }) => {
  const app = useApp();
  const { ownerWindow } = app;
  const [original] = useState(initialFormula);
  const [draft, setDraft] = useState(original.latex);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saveError, setSaveError] = useState(false);
  const source = draft.trim();
  const currentPreview = preview?.source === source ? preview : null;
  const result =
    currentPreview && "result" in currentPreview ? currentPreview.result : null;

  useEffect(() => {
    if (!source) {
      return;
    }
    let cancelled = false;
    const timer = ownerWindow.setTimeout(async () => {
      try {
        const { renderFormula } = await import("../data/formulaRenderer");
        if (!cancelled) {
          const result = await renderFormula(source, original.display);
          if (!cancelled) {
            setPreview({ source, result });
          }
        }
      } catch (error) {
        if (!cancelled) {
          setPreview({
            source,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }, 150);
    return () => {
      cancelled = true;
      ownerWindow.clearTimeout(timer);
    };
  }, [ownerWindow, original.display, source]);

  const focusSource = useCallback((textarea: HTMLTextAreaElement | null) => {
    textarea?.focus();
  }, []);

  const close = () => {
    app.setOpenDialog(null);
    app.focusContainer();
  };

  const save = () => {
    const current = getEditableFormula(
      app.scene.getNonDeletedElement(original.element.id),
    );
    if (
      !current ||
      current.fileId !== original.fileId ||
      current.latex !== original.latex ||
      app.state.viewModeEnabled ||
      !app.isInteractionEnabled()
    ) {
      setSaveError(true);
      return;
    }
    if (!result) {
      return;
    }

    const previousSize = getStoredSvgSize(app.files[current.fileId]);
    const { width, height } = getUncroppedWidthAndHeight(current.element);
    const nextWidth = previousSize
      ? (width * result.width) / previousSize.width
      : (height * result.width) / result.height;
    const nextHeight = previousSize
      ? (height * result.height) / previousSize.height
      : height;
    const fileId = nanoid(40) as FileId;
    const nextElement = newElementWith(current.element, {
      fileId,
      width: nextWidth,
      height: nextHeight,
      crop: null,
      status: "pending",
      customData: {
        ...current.element.customData,
        obsidianCanvas: {
          ...current.element.customData?.obsidianCanvas,
          latex: source,
          display: original.display,
        },
      },
    });

    updateBoundElements(nextElement, app.scene, {
      changedElements: new Map([[nextElement.id, nextElement]]),
      renderEnvironment: app.renderEnvironment,
    });
    app.syncActionResult({
      elements: app.scene
        .getElementsIncludingDeleted()
        .map((element) =>
          element.id === nextElement.id ? nextElement : element,
        ),
      files: {
        [fileId]: {
          id: fileId,
          mimeType: MIME_TYPES.svg,
          dataURL: result.dataURL,
          created: Date.now(),
        },
      },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    close();
  };

  return (
    <Dialog
      title={t("formula.edit")}
      size="regular"
      className="formula-dialog"
      onCloseRequest={close}
      closeOnClickOutside={false}
      autofocus={false}
    >
      <label className="formula-dialog__source">
        {t("formula.source")}
        <textarea
          ref={focusSource}
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
        />
      </label>
      <div className="formula-dialog__preview-label">
        {t("formula.preview")}
      </div>
      <div className="formula-dialog__preview" aria-live="polite">
        {result ? (
          <img src={result.dataURL} alt={t("formula.preview")} />
        ) : currentPreview && "error" in currentPreview ? (
          <span className="formula-dialog__error">
            {t("formula.invalid", { message: currentPreview.error })}
          </span>
        ) : (
          <span>{t(source ? "formula.loading" : "formula.empty")}</span>
        )}
      </div>
      {saveError && <p role="alert">{t("formula.changed")}</p>}
      <div className="formula-dialog__actions">
        <FilledButton color="muted" variant="outlined" onClick={close}>
          {t("buttons.cancel")}
        </FilledButton>
        <FilledButton
          disabled={!result || source === original.latex.trim() || saveError}
          onClick={save}
        >
          {t("formula.save")}
        </FilledButton>
      </div>
    </Dialog>
  );
};

export const FormulaDialog = ({ elementId }: { elementId: string }) => {
  const app = useApp();
  const formula = getEditableFormula(app.scene.getNonDeletedElement(elementId));
  return formula ? (
    <FormulaEditor key={elementId} initialFormula={formula} />
  ) : null;
};
