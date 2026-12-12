import { useEffect, useState } from "react";
import { isTextElement } from "@excalidraw/element";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import {
  ELEMENT_SELECTION_SIDEBAR,
  getElementDisplayIds,
} from "../elementSelectionMode";
import { useUIAppState } from "../context/ui-appState";
import { t } from "../i18n";

import {
  useApp,
  useExcalidrawElements,
  useExcalidrawSetAppState,
} from "./App.context";
import { getContextProperties } from "./ContextMenuProperties";
import { IconButton } from "./IconButton";
import { Sidebar } from "./Sidebar/Sidebar";
import { selectAllIcon } from "./icons";

import "./ElementSelectionSidebar.scss";

export const ElementSelectionModeButton = () => {
  const app = useApp();
  const setAppState = useExcalidrawSetAppState();
  const { openSidebar } = useUIAppState();
  const checked = openSidebar?.name === ELEMENT_SELECTION_SIDEBAR;
  const label = t("labels.multiSelectMode");
  return (
    <IconButton
      type="toggle"
      checked={checked}
      icon={selectAllIcon}
      title={label}
      aria-label={label}
      onSelect={() => {
        if (!checked) {
          app.text.textWysiwygSubmitHandler?.();
          app.setActiveTool({ type: "selection" });
        }
        setAppState({
          openSidebar: checked ? null : { name: ELEMENT_SELECTION_SIDEBAR },
          contextMenu: null,
        });
      }}
    />
  );
};

export const ElementSelectionSidebar = () => {
  const app = useApp();
  const elements = useExcalidrawElements();
  const { selectedElementIds } = useUIAppState();
  const ids = getElementDisplayIds(elements);
  const [checkedIds, setCheckedIds] = useState(
    () => new Set(Object.keys(selectedElementIds)),
  );
  const [pattern, setPattern] = useState("");
  const [matchText, setMatchText] = useState(false);
  const [regexResult, setRegexResult] = useState<number | "invalid" | null>(
    null,
  );
  useEffect(() => {
    setCheckedIds(new Set(Object.keys(selectedElementIds)));
  }, [selectedElementIds]);
  const selectableText = elements.filter(
    (element) =>
      isTextElement(element) &&
      !element.locked &&
      !app.scene.getContainerElement(element)?.locked,
  );
  const checkedElements = elements.filter((element) =>
    checkedIds.has(element.id),
  );
  const canEdit =
    checkedElements.length > 0 &&
    checkedElements.length === Object.keys(selectedElementIds).length &&
    checkedElements.every((element) => selectedElementIds[element.id]);
  const properties = canEdit ? getContextProperties(app, true) : [];
  const label = t("labels.multiSelectMode");
  const selectElements = (matches: readonly NonDeletedExcalidrawElement[]) => {
    setCheckedIds(new Set(matches.map(({ id }) => id)));
    app.api.selection.select(matches, {
      deep: true,
      includeBoundText: true,
      includeFrameChildren: true,
      includeLocked: true,
    });
  };
  const selectByPattern = () => {
    if (!pattern) {
      return;
    }
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, "u");
    } catch {
      setRegexResult("invalid");
      return;
    }
    const matches = elements.filter((element) => {
      const value = matchText
        ? isTextElement(element)
          ? element.originalText
          : undefined
        : ids.get(element.id);
      return value !== undefined && regex.test(value);
    });
    setRegexResult(matches.length);
    if (matches.length) {
      selectElements(matches);
    }
  };

  return (
    <Sidebar
      name={ELEMENT_SELECTION_SIDEBAR}
      docked
      className="element-selection-sidebar"
      aria-label={label}
    >
      <Sidebar.Header>{label}</Sidebar.Header>
      <details className="element-selection-sidebar__regex">
        <summary>{t("labels.selectByRegex")}</summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            selectByPattern();
          }}
        >
          <label>
            <span>{t("labels.regexSelectionScope")}</span>
            <select
              value={matchText ? "text" : "id"}
              onChange={(event) => {
                setMatchText(event.currentTarget.value === "text");
                setRegexResult(null);
              }}
            >
              <option value="id">{t("labels.regexSelectionIds")}</option>
              <option value="text">{t("labels.regexSelectionText")}</option>
            </select>
          </label>
          <label>
            <span>{t("labels.regexSelectionPattern")}</span>
            <input
              type="text"
              value={pattern}
              placeholder={matchText ? undefined : "^card-"}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={regexResult === "invalid"}
              onChange={(event) => {
                setPattern(event.currentTarget.value);
                setRegexResult(null);
              }}
            />
          </label>
          <button
            className="element-selection-sidebar__apply"
            type="submit"
            disabled={!pattern || !elements.length}
          >
            {t("labels.regexSelectionApply")}
          </button>
          {regexResult !== null && (
            <div role="status">
              {regexResult === "invalid"
                ? t("labels.regexSelectionInvalid")
                : regexResult === 0
                ? t("labels.regexSelectionNone")
                : t("labels.regexSelectionCount", {
                    count: regexResult,
                  })}
            </div>
          )}
        </form>
      </details>
      <div
        className="element-selection-sidebar__list"
        role="group"
        aria-label={label}
      >
        {elements.length ? (
          elements.map((element) => (
            <label key={element.id}>
              <input
                type="checkbox"
                checked={checkedIds.has(element.id)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setCheckedIds((previous) => {
                    const next = new Set(previous);
                    if (checked) {
                      next.add(element.id);
                    } else {
                      next.delete(element.id);
                    }
                    return next;
                  });
                }}
              />
              <span>{ids.get(element.id)}</span>
            </label>
          ))
        ) : (
          <span>{t("labels.noElementsToSelect")}</span>
        )}
      </div>
      <div className="element-selection-sidebar__actions">
        <button
          className="element-selection-sidebar__apply"
          type="button"
          onClick={() => selectElements(checkedElements)}
        >
          {t("labels.selectCheckedElements")}
        </button>
        <button
          className="element-selection-sidebar__apply"
          type="button"
          disabled={!selectableText.length}
          onClick={() => {
            setRegexResult(null);
            selectElements(selectableText);
          }}
        >
          {t("labels.selectAllText")}
        </button>
      </div>
      {!!properties.length && (
        <div className="element-selection-sidebar__properties">
          {properties.map((property) => (
            <details key={property.name} open>
              <summary>{t(property.label)}</summary>
              <div className="context-menu-properties">{property.controls}</div>
            </details>
          ))}
        </div>
      )}
    </Sidebar>
  );
};
