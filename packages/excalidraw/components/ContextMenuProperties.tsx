import { colorToHex, FONT_FAMILY, isTransparent } from "@excalidraw/common";
import {
  getContainerElement,
  getCommonTextStyleValue,
  hasStrokeColor,
  hasTextInk,
  isTextElement,
  isShapeTextLabel,
  supportsIndependentBackground,
  toolIsArrow,
} from "@excalidraw/element";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import {
  actionChangeBackgroundColor,
  actionChangeBackgroundOpacity,
  actionChangeFontFamily,
  actionChangeFontSize,
  actionChangeOpacity,
  actionChangeStrokeColor,
} from "../actions";
import { ELEMENT_SELECTION_SIDEBAR } from "../elementSelectionMode";
import { t } from "../i18n";
import {
  canChangeRoundness,
  hasBackground,
  hasFillStyle,
  hasFreedrawMode,
  hasRoughness,
  hasStrokeStyle,
  hasStrokeWidth,
} from "../scene";

import { getShapeActionPredicates } from "./shapeActionPredicates";
import { LibraryColorPicker } from "./ColorLibrary";

import type { AppClassProperties } from "../types";
import type { ContextMenuSubmenu } from "./ContextMenu";

const colorValue = (color: string, fallback: string) =>
  isTransparent(color) ? fallback : colorToHex(color)?.slice(0, 7) ?? fallback;

const ColorProperty = ({
  app,
  label,
  color,
  fallback,
  allowTransparent,
  onChange,
}: {
  app: AppClassProperties;
  label: string;
  color: string | null;
  fallback: string;
  allowTransparent?: boolean;
  onChange: (value: string) => void;
}) =>
  app.state.colorLibrary ? (
    <div className="context-menu-color-property">
      <span>{label}</span>
      <LibraryColorPicker
        library={app.state.colorLibrary}
        color={color}
        label={label}
        theme={app.state.theme}
        onChange={onChange}
        allowTransparent={allowTransparent}
      />
    </div>
  ) : (
    <label>
      {label}
      <input
        type="color"
        defaultValue={colorValue(color ?? "transparent", fallback)}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );

const NumberProperty = ({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}) => (
  <label>
    {label}
    <input
      key={value}
      type="number"
      min={min}
      max={max}
      step={1}
      defaultValue={value ?? ""}
      onBlur={(event) => {
        const next = event.currentTarget.valueAsNumber;
        if (Number.isFinite(next)) {
          const clamped = Math.round(Math.min(max, Math.max(min, next)));
          event.currentTarget.value = String(clamped);
          if (clamped !== value) {
            onCommit(clamped);
          }
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  </label>
);

export const getContextProperties = (
  app: AppClassProperties,
  commonOnly = false,
): ContextMenuSubmenu[] => {
  const { state, scene, actionManager } = app;
  const selected = scene.getSelectedElements(state);
  const [first] = selected;
  if (!first || selected.some((element) => element.locked)) {
    return [];
  }
  const text = selected.every(isTextElement);
  const applyToAllText = state.openSidebar?.name === ELEMENT_SELECTION_SIDEBAR;
  const predicates = getShapeActionPredicates(
    {
      ...state,
      activeTool: { ...state.activeTool, type: "selection", customType: null },
    },
    selected,
    scene.getNonDeletedElementsMap(),
    app,
  );
  const render = actionManager.renderAction;
  const common = (
    supports: (element: NonDeletedExcalidrawElement) => boolean,
  ) => !commonOnly || selected.every(supports);
  const shared = <T,>(read: (element: NonDeletedExcalidrawElement) => T) => {
    const value = read(first);
    return common((element) => Object.is(read(element), value)) ? value : null;
  };
  const actionOrigin = commonOnly ? "ui" : "contextMenu";
  const transparent = isTransparent(first.backgroundColor);
  const separateOpacity = selected.every(supportsIndependentBackground);
  const canUseTransparent =
    common((element) => element.type !== "stickynote") &&
    first.type !== "stickynote";
  const menus: ContextMenuSubmenu[] = [
    {
      name: "objectStyle",
      label: "labels.objectStyle",
      items: [],
      controls: (
        <>
          {predicates.strokeColor &&
            common(
              (element) =>
                hasStrokeColor(element.type) &&
                !(
                  state.colorLibrary &&
                  hasTextInk(element.type) &&
                  !isShapeTextLabel(element)
                ),
            ) && (
              <ColorProperty
                app={app}
                label={t(text ? "labels.textColor" : "labels.stroke")}
                color={shared((element) =>
                  applyToAllText && isTextElement(element)
                    ? getCommonTextStyleValue(
                        element.textStyles ?? [],
                        0,
                        element.originalText.length,
                        "color",
                        element.strokeColor,
                      ) ?? null
                    : element.strokeColor,
                )}
                fallback="#1e1e1e"
                allowTransparent={
                  canUseTransparent && !selected.some(isShapeTextLabel)
                }
                onChange={(color) =>
                  actionManager.executeAction(
                    actionChangeStrokeColor,
                    actionOrigin,
                    { color },
                  )
                }
              />
            )}
          {!text &&
            predicates.backgroundColor &&
            common((element) => hasBackground(element.type)) && (
              <>
                <ColorProperty
                  app={app}
                  label={t("labels.background")}
                  color={shared((element) => element.backgroundColor)}
                  fallback="#ffffff"
                  allowTransparent={canUseTransparent}
                  onChange={(color) =>
                    actionManager.executeAction(
                      actionChangeBackgroundColor,
                      actionOrigin,
                      { color },
                    )
                  }
                />
                {separateOpacity && (
                  <NumberProperty
                    label={t("labels.backgroundOpacity")}
                    value={shared(
                      (element) =>
                        element.backgroundOpacity ??
                        (isTransparent(element.backgroundColor)
                          ? 100
                          : element.opacity),
                    )}
                    min={0}
                    max={100}
                    onCommit={(value) =>
                      actionManager.executeAction(
                        actionChangeBackgroundOpacity,
                        actionOrigin,
                        value,
                      )
                    }
                  />
                )}
                {first.type !== "stickynote" && !state.colorLibrary && (
                  <label>
                    {t("labels.transparentFill")}
                    <input
                      type="checkbox"
                      defaultChecked={transparent}
                      onChange={(event) =>
                        actionManager.executeAction(
                          actionChangeBackgroundColor,
                          actionOrigin,
                          {
                            color: event.currentTarget.checked
                              ? "transparent"
                              : "#ffffff",
                          },
                        )
                      }
                    />
                  </label>
                )}
              </>
            )}
          <NumberProperty
            label={t(
              separateOpacity ? "labels.strokeOpacity" : "labels.opacity",
            )}
            value={shared((element) => element.opacity)}
            min={0}
            max={100}
            onCommit={(value) =>
              actionManager.executeAction(
                actionChangeOpacity,
                actionOrigin,
                value,
              )
            }
          />
          {!text &&
            predicates.fill &&
            common((element) => hasFillStyle(element.type)) &&
            render("changeFillStyle")}
          {!text &&
            predicates.strokeWidth &&
            common((element) => hasStrokeWidth(element.type)) &&
            render("changeStrokeWidth")}
          {!text &&
            predicates.strokeStyle &&
            common((element) => hasStrokeStyle(element.type)) &&
            render("changeStrokeStyle")}
          {!text &&
            predicates.sloppiness &&
            common((element) => hasRoughness(element.type)) &&
            render("changeSloppiness")}
          {!text &&
            predicates.roundness &&
            common((element) => canChangeRoundness(element.type)) &&
            render("changeRoundness")}
          {!text &&
            predicates.freedrawMode &&
            common((element) => hasFreedrawMode(element.type)) &&
            render("changeFreedrawMode")}
        </>
      ),
    },
  ];

  if (text && isTextElement(first)) {
    const fonts = Object.entries(FONT_FAMILY);
    const container = getContainerElement(
      first,
      scene.getNonDeletedElementsMap(),
    );
    menus.unshift({
      name: "textFormat",
      label: "labels.textFormat",
      items: [],
      controls: (
        <>
          <NumberProperty
            label={t("labels.fontSizeNumber")}
            value={shared((element) => {
              if (!isTextElement(element)) {
                return null;
              }
              const baseSize = element.baseFontSize ?? element.fontSize;
              return applyToAllText
                ? getCommonTextStyleValue(
                    element.textStyles ?? [],
                    0,
                    element.originalText.length,
                    "fontSize",
                    baseSize,
                  ) ?? null
                : baseSize;
            })}
            min={1}
            max={1000}
            onCommit={(value) =>
              actionManager.executeAction(
                actionChangeFontSize,
                actionOrigin,
                value,
              )
            }
          />
          {app.props.UIOptions.textFontFamily === undefined && (
            <label>
              {t("labels.fontFamily")}
              <select
                defaultValue={String(first.fontFamily)}
                onChange={(event) => {
                  const family = fonts.find(
                    ([, id]) => String(id) === event.currentTarget.value,
                  )?.[1];
                  if (family) {
                    actionManager.executeAction(
                      actionChangeFontFamily,
                      actionOrigin,
                      {
                        currentItemFontFamily: family,
                        currentHoveredFontFamily: null,
                      },
                    );
                  }
                }}
              >
                {!fonts.some(([, id]) => id === first.fontFamily) && (
                  <option value={String(first.fontFamily)}>
                    {first.fontFamily}
                  </option>
                )}
                {fonts.map(([name, id]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {render("changeTextAlign")}
          {(first.shapeTextBox || container || predicates.verticalAlign) &&
            common(
              (element) =>
                isTextElement(element) &&
                (!!element.shapeTextBox ||
                  !!getContainerElement(
                    element,
                    scene.getNonDeletedElementsMap(),
                  )),
            ) &&
            render("changeVerticalAlign")}
        </>
      ),
    });
  }

  if (
    !text &&
    predicates.arrowType &&
    common((element) => toolIsArrow(element.type))
  ) {
    menus.push({
      name: "arrowAppearance",
      label: "labels.arrowAppearance",
      items: [],
      controls: render("changeArrowProperties"),
    });
  }

  return menus;
};
