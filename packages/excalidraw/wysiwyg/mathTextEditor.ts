import { Prec, StateEffect, StateField, Transaction } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, keymap } from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  invertedEffects,
  isolateHistory,
} from "@codemirror/commands";

import {
  appendMathRun,
  getMathSpans,
  getReadyMathVector,
  mapTextStyles,
} from "@excalidraw/element";

import type { MathSpan, TextStyleRange } from "@excalidraw/element";

import { t } from "../i18n";

import type { EditorState } from "@codemirror/state";
import type { DecorationSet } from "@codemirror/view";

type Vector = NonNullable<ReturnType<typeof getReadyMathVector>>;

class FormulaWidget extends WidgetType {
  constructor(
    private readonly formula: MathSpan,
    private readonly vector: Vector,
  ) {
    super();
  }

  eq(other: FormulaWidget) {
    return (
      this.formula.latex === other.formula.latex &&
      this.formula.display === other.formula.display
    );
  }

  toDOM(view: EditorView) {
    const doc = view.dom.ownerDocument;
    const outer = doc.createElement("span");
    outer.className = this.formula.display
      ? "excalidraw-math-widget excalidraw-math-widget--display"
      : "excalidraw-math-widget";
    outer.setAttribute("role", "img");
    outer.setAttribute("aria-label", this.formula.latex);
    const [, top, width, height] = this.vector.viewBox;
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 ${top} ${width} ${height}`);
    svg.style.width = `${width / 1000}em`;
    svg.style.height = `${height / 1000}em`;
    svg.style.verticalAlign = `${-Math.max(0, top + height) / 1000}em`;
    svg.setAttribute("aria-hidden", "true");
    appendMathRun(
      svg,
      { type: "math", vector: this.vector, scale: 1, width, x: 0 },
      0,
      0,
      "currentColor",
    );
    outer.appendChild(svg);
    outer.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      const selected = view.posAtDOM(outer);
      const span = view.state
        .field(formulaSpans)
        .find(({ from, to }) => selected >= from && selected <= to);
      if (span) {
        view.dispatch({
          selection: { anchor: span.from + (span.display ? 2 : 1) },
        });
        view.focus();
      }
    });
    return outer;
  }
}

const formulaSpans = StateField.define<readonly MathSpan[]>({
  create: (state) => getMathSpans(state.doc.toString()),
  update: (spans, transaction) =>
    transaction.docChanged
      ? getMathSpans(transaction.newDoc.toString())
      : spans,
});

const formulaDecorations = (state: EditorState): DecorationSet => {
  const ranges = state.selection.ranges;
  return Decoration.set(
    state.field(formulaSpans).flatMap((span) => {
      if (ranges.some(({ from, to }) => to >= span.from && from <= span.to)) {
        return [];
      }
      try {
        const vector = getReadyMathVector(span.latex, span.display);
        if (vector) {
          return [
            Decoration.replace({
              widget: new FormulaWidget(span, vector),
              block: span.display,
            }).range(span.from, span.to),
          ];
        }
      } catch {
        // Keep invalid or incomplete TeX visible as source.
      }
      return [];
    }),
  );
};

const refreshFormulas = StateEffect.define<null>();
const formulaField = StateField.define<DecorationSet>({
  create: formulaDecorations,
  update: (decorations, transaction) =>
    transaction.docChanged ||
    transaction.selection ||
    transaction.effects.some((effect) => effect.is(refreshFormulas))
      ? formulaDecorations(transaction.state)
      : decorations,
  provide: (field) => EditorView.decorations.from(field),
});

const setStyles = StateEffect.define<readonly TextStyleRange[]>({
  map: (styles, changes) =>
    mapTextStyles(styles, (pos, assoc) => changes.mapPos(pos, assoc)),
});
const setStyleColorResolver = StateEffect.define<(color: string) => string>();

const textStylesField = StateField.define<readonly TextStyleRange[]>({
  create: () => [],
  update: (styles, transaction) => {
    for (const effect of transaction.effects) {
      if (effect.is(setStyles)) {
        return effect.value;
      }
    }
    return transaction.docChanged
      ? mapTextStyles(styles, (pos, assoc) =>
          transaction.changes.mapPos(pos, assoc),
        )
      : styles;
  },
});

const colorResolverField = StateField.define<(color: string) => string>({
  create: () => (color) => color,
  update: (resolver, transaction) => {
    for (const effect of transaction.effects) {
      if (effect.is(setStyleColorResolver)) {
        return effect.value;
      }
    }
    return resolver;
  },
});

const styleDecorations = EditorView.decorations.compute(
  [textStylesField, colorResolverField],
  (state) => {
    const colorForDisplay = state.field(colorResolverField);
    return Decoration.set(
      state.field(textStylesField).map((style) =>
        Decoration.mark({
          attributes: {
            style: [
              style.fontSize && `font-size:${style.fontSize}px`,
              style.bold && "font-weight:bold",
              style.italic && "font-style:italic",
              style.color && `color:${colorForDisplay(style.color)}`,
            ]
              .filter(Boolean)
              .join(";"),
          },
        }).range(style.from, style.to),
      ),
    );
  },
);

const editorTheme = EditorView.theme({
  "&": {
    color: "inherit",
    font: "inherit",
    lineHeight: "inherit",
    height: "auto",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    font: "inherit",
    lineHeight: "inherit",
    overflow: "visible",
  },
  ".cm-content": { padding: "0", caretColor: "currentColor" },
  ".cm-line": { padding: "0", textAlign: "inherit" },
  ".excalidraw-math-widget": {
    display: "inline-block",
    lineHeight: "normal",
    cursor: "text",
  },
  ".excalidraw-math-widget--display": {
    display: "block",
    textAlign: "center",
    padding: "0.25em 0",
  },
});

export const mountMathTextEditor = (
  anchor: HTMLTextAreaElement,
  options: {
    textStyles: readonly TextStyleRange[];
    onInput: (styles: readonly TextStyleRange[], source: string) => void;
    onBlur: () => void;
    onKeyDown: (event: KeyboardEvent) => void;
    onContextMenu: (event: MouseEvent) => void;
    colorForDisplay: (color: string) => string;
    focusOnMount: boolean;
  },
) => {
  const doc = anchor.ownerDocument;
  const parent = doc.createElement("div");
  parent.className = "excalidraw-wysiwyg excalidraw-math-editor";
  parent.oncontextmenu = options.onContextMenu;
  parent.onpointerdown = (event) => {
    if (event.button === 2 && anchor.selectionStart !== anchor.selectionEnd) {
      event.preventDefault();
    }
    event.stopPropagation();
  };
  anchor.after(parent);
  let synchronizing = false;
  let destroyed = false;
  const initialSelection =
    anchor.selectionDirection === "backward"
      ? { anchor: anchor.selectionEnd, head: anchor.selectionStart }
      : { anchor: anchor.selectionStart, head: anchor.selectionEnd };
  const view = new EditorView({
    doc: anchor.value,
    selection: initialSelection,
    parent,
    root: doc,
    extensions: [
      formulaSpans,
      formulaField,
      textStylesField.init(() => options.textStyles),
      colorResolverField.init(() => options.colorForDisplay),
      styleDecorations,
      editorTheme,
      EditorView.lineWrapping,
      history(),
      invertedEffects.of((transaction) => {
        const previous = transaction.startState.field(textStylesField);
        return previous !== transaction.state.field(textStylesField)
          ? [setStyles.of(previous)]
          : [];
      }),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      EditorView.contentAttributes.of({
        "aria-label": t("formula.mixedEditor"),
        spellcheck: "false",
      }),
      EditorView.updateListener.of((update) => {
        const styles = update.state.field(textStylesField);
        const stylesChanged =
          styles !== update.startState.field(textStylesField);
        if (
          synchronizing ||
          (!update.docChanged && !update.selectionSet && !stylesChanged)
        ) {
          return;
        }
        if (update.docChanged) {
          anchor.value = update.state.doc.toString();
        }
        const range = update.state.selection.main;
        anchor.setSelectionRange(
          range.from,
          range.to,
          range.anchor > range.head ? "backward" : "forward",
        );
        if (update.docChanged || stylesChanged) {
          const source = anchor.value;
          queueMicrotask(() => {
            if (!destroyed) {
              options.onInput(styles, source);
            }
          });
        }
      }),
      Prec.highest(
        EditorView.domEventHandlers({
          blur: () => queueMicrotask(options.onBlur),
          keydown: (event) => {
            options.onKeyDown(event);
            return event.defaultPrevented;
          },
        }),
      ),
    ],
  });

  const syncStyle = () => {
    parent.style.cssText = anchor.style.cssText;
    parent.style.visibility = "visible";
    parent.style.pointerEvents = "auto";
    if (anchor.style.overflow === "auto") {
      view.dom.style.height = "100%";
      view.scrollDOM.style.overflow = "auto";
    } else {
      parent.style.height = "auto";
      parent.style.overflow = "visible";
    }
  };
  syncStyle();
  anchor.style.visibility = "hidden";
  anchor.style.pointerEvents = "none";
  const focus = () => view.contentDOM.focus({ preventScroll: true });
  if (options.focusOnMount) {
    focus();
  }

  return {
    contains: (target: Node | null) => parent.contains(target),
    focus,
    setSelection: (start: number, end: number) => {
      view.dispatch({
        selection: {
          anchor: Math.min(start, view.state.doc.length),
          head: Math.min(end, view.state.doc.length),
        },
      });
    },
    syncStyle,
    getStyles: () => view.state.field(textStylesField),
    setStyles: (styles: readonly TextStyleRange[]) => {
      view.dispatch({
        effects: setStyles.of(styles),
        annotations: isolateHistory.of("full"),
      });
    },
    refreshColors: (colorForDisplay: (color: string) => string) => {
      view.dispatch({
        effects: setStyleColorResolver.of(colorForDisplay),
        annotations: Transaction.addToHistory.of(false),
      });
    },
    refreshFormulas: () =>
      view.dispatch({
        effects: refreshFormulas.of(null),
        annotations: Transaction.addToHistory.of(false),
      }),
    syncText: (styles?: readonly TextStyleRange[]) => {
      const changed = anchor.value !== view.state.doc.toString();
      if (changed || (styles && styles !== view.state.field(textStylesField))) {
        synchronizing = true;
        try {
          view.dispatch({
            changes: changed
              ? {
                  from: 0,
                  to: view.state.doc.length,
                  insert: anchor.value,
                }
              : undefined,
            effects: styles ? setStyles.of(styles) : undefined,
            annotations: Transaction.addToHistory.of(false),
            selection: {
              anchor: anchor.selectionStart,
              head: anchor.selectionEnd,
            },
          });
        } finally {
          synchronizing = false;
        }
      }
    },
    destroy: () => {
      destroyed = true;
      view.destroy();
      parent.remove();
    },
  };
};
