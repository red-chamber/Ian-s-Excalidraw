import {
  getContainerElement,
  getStickyNoteLayout,
  isNonDeletedElement,
  isStickyNoteElement,
  isTextElement,
  newElementWith,
  refreshTextDimensions,
  replaceTextStyleRanges,
  updateBoundElements,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/history";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { searchIcon } from "../components/icons";
import { expandTextReplacement } from "../data/textSearch";

import type { TextSearchMatch } from "../data/textSearch";
import type { AppClassProperties } from "../types";
import type { Action } from "./types";

export const getSearchableText = (app: AppClassProperties, id: string) => {
  const element = app.scene.getNonDeletedElement(id);
  return isTextElement(element) &&
    !element.locked &&
    !app.scene.getContainerElement(element)?.locked
    ? element
    : null;
};

export const actionFindReplaceText: Action = {
  name: "findReplaceText",
  label: "textSearch.title",
  icon: searchIcon,
  trackEvent: false,
  perform: (_elements, state, _data, app) => {
    const elementIds = Object.keys(state.selectedElementIds).filter((id) =>
      getSearchableText(app, id),
    );
    if (!elementIds.length || state.viewModeEnabled || state.openDialog) {
      return false;
    }
    return {
      appState: {
        ...state,
        openDialog: { name: "findReplaceText", elementIds },
      },
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    };
  },
};

export type TextSearchSource = Readonly<{ id: string; text: string }>;

export const replaceTextMatches = (
  app: AppClassProperties,
  sources: readonly TextSearchSource[],
  matches: readonly TextSearchMatch[],
  replacement: string,
  regex: boolean,
) => {
  if (
    !matches.length ||
    app.state.viewModeEnabled ||
    !app.isInteractionEnabled()
  ) {
    return null;
  }

  const sourceElements = [];
  for (const { id, text } of sources) {
    const element = getSearchableText(app, id);
    if (!element || element.originalText !== text) {
      return null;
    }
    sourceElements.push(element);
  }

  const grouped = new Map<number, TextSearchMatch[]>();
  for (const match of matches) {
    const group = grouped.get(match.sourceIndex);
    if (group) {
      group.push(match);
    } else {
      grouped.set(match.sourceIndex, [match]);
    }
  }

  const { scene, renderEnvironment } = app;
  const elementsMap = scene.getNonDeletedElementsMap();
  const updates = new Map<string, ExcalidrawElement>();
  let count = 0;
  let nextOffset = matches[0].to;
  for (const [sourceIndex, group] of grouped) {
    const { text } = sources[sourceIndex];
    const element = sourceElements[sourceIndex];

    const changes = group.flatMap((match) => {
      const { from, to } = match;
      const insert = expandTextReplacement(text, match, replacement, regex);
      if (match === matches[0]) {
        nextOffset = from + Math.max(insert.length, Number(from === to));
      }
      return insert === text.slice(from, to) ? [] : [{ from, to, insert }];
    });
    if (!changes.length) {
      continue;
    }

    const parts = [];
    let offset = 0;
    for (const { from, to, insert } of changes) {
      parts.push(text.slice(offset, from), insert);
      offset = to;
    }
    parts.push(text.slice(offset));
    const originalText = parts.join("");
    const updatedText = {
      ...element,
      originalText,
      textStyles: element.textStyles?.length
        ? replaceTextStyleRanges(element.textStyles, changes)
        : element.textStyles,
    };
    const container = getContainerElement(element, elementsMap);
    const sticky = isStickyNoteElement(container)
      ? getStickyNoteLayout(container, updatedText, {
          originalText,
          renderEnvironment,
        })
      : null;
    if (sticky && container) {
      updates.set(container.id, newElementWith(container, sticky.container));
    }
    updates.set(
      element.id,
      newElementWith(element, {
        originalText,
        textStyles: updatedText.textStyles,
        ...(sticky?.text ??
          refreshTextDimensions(
            { ...updatedText, text: originalText },
            container,
            elementsMap,
            originalText,
            undefined,
            renderEnvironment,
          )),
      }),
    );
    count += changes.length;
  }

  if (updates.size) {
    for (const element of updates.values()) {
      if (isNonDeletedElement(element)) {
        updateBoundElements(element, scene, {
          changedElements: updates,
          renderEnvironment,
        });
      }
    }
    app.syncActionResult({
      elements: scene
        .getElementsIncludingDeleted()
        .map((element) => updates.get(element.id) ?? element),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }
  return { count, nextOffset };
};
