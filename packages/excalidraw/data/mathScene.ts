import { getFontString } from "@excalidraw/common";
import {
  getMathSpans,
  isTextElement,
  loadMathText,
  loadMathTextForElements,
  measureMathText,
} from "@excalidraw/element";

import type {
  ExcalidrawElement,
  ExcalidrawTextElement,
} from "@excalidraw/element/types";

import { getEditableFormula } from "./formula";

const cardSource = (element: ExcalidrawElement) => {
  const original = element.customData?.obsidianCanvas;
  return element.type === "rectangle" &&
    !element.isDeleted &&
    original?.type === "text" &&
    typeof original.markdown === "string" &&
    element.groupIds.includes(`card_${element.id}`)
    ? (original.markdown as string)
    : null;
};

export const hasMathSceneContent = (
  elements: readonly ExcalidrawElement[] | null | undefined,
) =>
  elements?.some((element) =>
    element.type === "text"
      ? typeof element.originalText === "string" &&
        getMathSpans(element.originalText).length > 0
      : cardSource(element)?.includes("$"),
  ) ?? false;

export const prepareMathScene = async (
  input: readonly ExcalidrawElement[] | null | undefined,
): Promise<readonly ExcalidrawElement[] | null | undefined> => {
  await loadMathTextForElements(input);
  if (!input) {
    return input;
  }

  // The original converter kept Obsidian Markdown on the card and created
  // separate text and formula images inside its group. Upgrade only cards
  // whose original source and child formulas still correspond.
  const cards = input.filter((element) => cardSource(element)?.includes("$"));
  if (!cards.length) {
    return input;
  }

  const groups = new Map<string, ExcalidrawElement[]>();
  for (const element of input) {
    if (element.isDeleted) {
      continue;
    }
    for (const groupId of element.groupIds) {
      if (groupId.startsWith("card_")) {
        const members = groups.get(groupId) ?? [];
        members.push(element);
        groups.set(groupId, members);
      }
    }
  }
  const remove = new Set<string>();
  const replacements = new Map<string, ExcalidrawTextElement>();
  for (const card of cards) {
    const members = groups.get(`card_${card.id}`) ?? [];
    const formulas = members
      .map(getEditableFormula)
      .filter((formula) => formula !== null);
    if (!formulas.length) {
      continue;
    }
    const paragraphs = members.filter(isTextElement);
    const sample = paragraphs[0];
    if (!sample || paragraphs.some((paragraph) => paragraph.version > 1)) {
      continue;
    }
    const markdown = cardSource(card)!;
    const spans = getMathSpans(markdown);
    if (spans.length !== formulas.length) {
      continue;
    }

    let source = markdown;
    for (let index = spans.length - 1; index >= 0; index--) {
      const { from, to, display } = spans[index];
      const latex = formulas[index].latex;
      const delimiters = display ? "$$" : "$";
      source =
        source.slice(0, from) +
        delimiters +
        latex +
        delimiters +
        source.slice(to);
    }
    source = source
      .replace(/^#{1,6}[ \t]+/gm, "")
      .replace(/^[-*][ \t]+/gm, "•  ");

    await loadMathText();
    const width = card.width - 36;
    let fontSize = Math.min(21.5, ...paragraphs.map((text) => text.fontSize));
    const measure = () =>
      measureMathText(
        source,
        getFontString({ ...sample, fontSize }),
        fontSize * 1.32,
        width,
      );
    let layout = measure();
    while (layout && layout.height > card.height - 32 && fontSize > 11) {
      fontSize -= 0.5;
      layout = measure();
    }
    if (!layout || layout.height > card.height - 32) {
      continue;
    }
    replacements.set(sample.id, {
      ...sample,
      x: card.x + 18,
      y: card.y + 16,
      width,
      height: layout.height,
      fontSize,
      lineHeight: 1.32 as ExcalidrawTextElement["lineHeight"],
      strokeColor: "#203047",
      text: layout.text,
      originalText: source,
      autoResize: false,
    });
    for (const member of paragraphs.slice(1)) {
      remove.add(member.id);
    }
    for (const formula of formulas) {
      remove.add(formula.element.id);
    }
  }

  return replacements.size
    ? input.flatMap((element) =>
        remove.has(element.id) ? [] : [replacements.get(element.id) ?? element],
      )
    : input;
};
