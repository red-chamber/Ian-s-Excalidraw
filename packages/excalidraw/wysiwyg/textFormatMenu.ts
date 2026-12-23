import { getCommonTextStyleValue } from "@excalidraw/element";

import type { TextStyle, TextStyleRange } from "@excalidraw/element";

import { t } from "../i18n";

import "./textFormatMenu.scss";

export const createTextFormatMenu = (options: {
  container: HTMLElement;
  getContext: () => {
    from: number;
    to: number;
    fontSize: number;
    color: string;
    palette: readonly string[];
  };
  getStyles: () => readonly TextStyleRange[];
  apply: (from: number, to: number, patch: TextStyle) => void;
  copyFormat: (from: number) => void;
  pasteFormat: (from: number, to: number) => void;
  hasFormat: () => boolean;
  selectAll: () => void;
  focusEditor: () => void;
}) => {
  const { container } = options;
  const doc = container.ownerDocument;
  let menu: HTMLDivElement | null = null;

  const close = () => {
    if (!menu) {
      return false;
    }
    menu.remove();
    menu = null;
    return true;
  };

  const open = (event: MouseEvent, anchor: HTMLElement) => {
    event.preventDefault();
    event.stopPropagation();
    close();
    const { from, to, fontSize, color, palette } = options.getContext();
    const panel = doc.createElement("div");
    panel.className = "text-format-menu";
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", t("labels.textFormat"));
    panel.addEventListener("contextmenu", (event) => event.preventDefault());
    panel.addEventListener("pointerdown", (event) => event.stopPropagation());
    panel.addEventListener("mousedown", (event) => {
      const Element = doc.defaultView?.Element;
      // Keep the editor focused when pressing the padding or a swatch gap.
      // Focusable controls can still take focus and commit the number field.
      if (
        event.button === 0 &&
        !(
          Element &&
          event.target instanceof Element &&
          event.target.closest("button, input, label")
        )
      ) {
        event.preventDefault();
      }
    });
    panel.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        options.focusEditor();
      }
    });

    const button = (label: string, onClick: () => void) => {
      const item = doc.createElement("button");
      item.type = "button";
      item.textContent = label;
      item.addEventListener("click", onClick);
      return item;
    };

    if (from === to) {
      panel.append(
        button(t("labels.selectAll"), () => {
          close();
          options.selectAll();
        }),
      );
    } else {
      const shared = <K extends keyof TextStyle>(
        key: K,
        fallback: TextStyle[K],
      ) =>
        getCommonTextStyleValue(options.getStyles(), from, to, key, fallback);
      const sizeLabel = doc.createElement("label");
      const size = doc.createElement("input");
      size.type = "number";
      size.min = "1";
      size.max = "1000";
      size.step = "any";
      const sharedSize = shared("fontSize", fontSize);
      size.value = sharedSize === undefined ? "" : String(sharedSize);
      sizeLabel.append(t("labels.fontSizeNumber"), size);
      const updateSize = () => {
        if (size.validity.valid && size.value !== "") {
          options.apply(from, to, { fontSize: size.valueAsNumber });
        }
      };
      size.addEventListener("change", updateSize);
      size.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          if (size.validity.valid && size.value !== "") {
            updateSize();
            close();
            options.focusEditor();
          }
        }
      });

      const toggles = doc.createElement("div");
      toggles.className = "text-format-menu__toggles";
      for (const [key, label] of [
        ["bold", "labels.boldText"],
        ["italic", "labels.italicText"],
      ] as const) {
        const item = button(t(label), () => {
          options.apply(from, to, { [key]: shared(key, false) !== true });
          item.setAttribute(
            "aria-pressed",
            String(shared(key, false) === true),
          );
        });
        item.setAttribute("aria-pressed", String(shared(key, false) === true));
        toggles.append(item);
      }

      const colors = doc.createElement("div");
      colors.className = "text-format-menu__colors";
      colors.setAttribute("role", "group");
      colors.setAttribute("aria-label", t("labels.textColor"));
      for (const swatch of palette) {
        const item = button("", () => {
          options.apply(from, to, { color: swatch });
          for (const child of colors.children) {
            child.setAttribute("aria-pressed", String(child === item));
          }
        });
        item.style.backgroundColor = swatch;
        item.title = swatch.toUpperCase();
        item.setAttribute("aria-label", item.title);
        item.setAttribute(
          "aria-pressed",
          String(shared("color", color) === swatch),
        );
        colors.append(item);
      }
      const formatBrush = doc.createElement("div");
      formatBrush.className = "text-format-menu__toggles";
      const paste = button(t("labels.pasteTextFormat"), () => {
        options.pasteFormat(from, to);
        close();
        options.focusEditor();
      });
      paste.disabled = !options.hasFormat();
      formatBrush.append(
        button(t("labels.copyTextFormat"), () => {
          options.copyFormat(from);
          close();
          options.focusEditor();
        }),
        paste,
      );

      panel.append(
        sizeLabel,
        toggles,
        colors,
        formatBrush,
        button(t("labels.resetTextStyle"), () => {
          options.apply(from, to, {
            color: undefined,
            fontSize: undefined,
            bold: false,
            italic: false,
          });
          close();
          options.focusEditor();
        }),
      );
    }

    container.append(panel);
    menu = panel;
    const bounds = container.getBoundingClientRect();
    const origin =
      event.clientX || event.clientY
        ? { x: event.clientX, y: event.clientY }
        : anchor.getBoundingClientRect();
    panel.style.left = `${Math.max(
      0,
      Math.min(origin.x - bounds.left, bounds.width - panel.offsetWidth),
    )}px`;
    panel.style.top = `${Math.max(
      0,
      Math.min(origin.y - bounds.top, bounds.height - panel.offsetHeight),
    )}px`;
  };

  return {
    open,
    close,
    get isOpen() {
      return menu !== null;
    },
    contains: (node: Node | null) => !!menu?.contains(node),
  };
};
