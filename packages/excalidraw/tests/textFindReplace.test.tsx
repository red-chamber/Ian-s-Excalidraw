import {
  fitShapeTextBox,
  getBoundTextElement,
  getShapeTextLayout,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/history";

import { clearAppStateForLocalStorage } from "../appState";
import { restoreAppState } from "../data/restore";
import { expandTextReplacement } from "../data/textSearch";
import { findTextMatches } from "../data/textSearch-worker.chunk";
import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Keyboard, Pointer } from "./helpers/ui";
import { act, fireEvent, render, screen, waitFor, within } from "./test-utils";

const loadCards = (sources: string[]) => {
  const { app } = window.h;
  const cards = sources.map((source, index) => {
    const card = API.createElement({
      type: "rectangle",
      x: 100 + index * 210,
      y: 100,
      width: 180,
      height: 100,
    });
    const original = API.createElement({
      type: "text",
      text: source,
      containerId: card.id,
    });
    const label = {
      ...original,
      textStyles: index === 0 ? [{ from: 0, to: 7, bold: true }] : undefined,
      ...getShapeTextLayout(card, original, fitShapeTextBox(card)),
    };
    return [
      { ...card, boundElements: [{ id: label.id, type: "text" as const }] },
      label,
    ] as const;
  });
  act(() =>
    app.updateScene({
      elements: cards.flat(),
      captureUpdate: CaptureUpdateAction.NEVER,
    }),
  );
  return cards.map(([card]) => {
    const label = getBoundTextElement(
      card,
      app.scene.getNonDeletedElementsMap(),
    )!;
    return {
      card,
      label,
      x: label.x + label.width / 2,
      y: label.y + label.height / 2,
      read: () => app.scene.getNonDeletedElement(label.id),
    };
  });
};

it("offers find and replace for a single text box and searches only that box", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const [first, other] = loadCards(["Item 12", "Item 12"]);
  const mouse = new Pointer("mouse");
  mouse.rightClickAt(first.card.x, first.y);
  expect(screen.queryByTestId("findReplaceText")).toBeNull();

  mouse.rightClickAt(first.x, first.y);
  fireEvent.click(await screen.findByTestId("findReplaceText"));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Find and replace" }),
  );
  expect(dialog.getByText("Text boxes selected: 1")).toBeInTheDocument();

  fireEvent.change(dialog.getByRole("textbox", { name: "Find" }), {
    target: { value: "Item" },
  });
  fireEvent.change(dialog.getByRole("textbox", { name: "Replace with" }), {
    target: { value: "$&" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Find" }));
  expect(await dialog.findByText("Match 1 of 1")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Replace" }));
  expect(first.read()).toMatchObject({
    originalText: "$& 12",
    textStyles: [{ from: 0, to: 5, bold: true }],
  });
  expect(other.read()).toMatchObject({ originalText: "Item 12" });
  expect(await dialog.findByText("No matches")).toBeInTheDocument();
});

it("replaces regex matches across Ctrl-selected text boxes as a single undoable edit", async () => {
  await render(<Excalidraw UIOptions={{ shapeTextOnly: true }} />);
  const { app } = window.h;
  const [first, second, other] = loadCards([
    "Item 12 and ITEM 83",
    "Item 4",
    "Item 12",
  ]);
  const mouse = new Pointer("mouse");
  Keyboard.withModifierKeys({ ctrl: true }, () => {
    mouse.clickAt(first.x, first.y);
    mouse.clickAt(second.x, second.y);
  });
  expect(app.state.selectedElementIds).toEqual({
    [first.label.id]: true,
    [second.label.id]: true,
  });

  mouse.rightClickAt(second.x, second.y);
  fireEvent.click(await screen.findByTestId("findReplaceText"));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Find and replace" }),
  );
  expect(dialog.getByText("Text boxes selected: 2")).toBeInTheDocument();

  fireEvent.click(
    dialog.getByRole("checkbox", { name: "JavaScript regular expression" }),
  );
  const input = dialog.getByRole("textbox", { name: "Find" });
  const find = dialog.getByRole("button", { name: "Find" });
  fireEvent.change(input, { target: { value: "[" } });
  fireEvent.click(find);
  expect(await dialog.findByRole("alert")).toHaveTextContent(
    "Invalid regular expression",
  );

  fireEvent.change(input, { target: { value: "item (?<n>\\d+)" } });
  fireEvent.change(dialog.getByRole("textbox", { name: "Flags" }), {
    target: { value: "i" },
  });
  fireEvent.change(dialog.getByRole("textbox", { name: "Replace with" }), {
    target: { value: "#$<n>" },
  });
  fireEvent.click(find);
  expect(await dialog.findByText("Match 1 of 3")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Next" }));
  expect(dialog.getByText("Match 2 of 3")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Replace all" }));
  await waitFor(() =>
    expect(second.read()).toMatchObject({ originalText: "#4" }),
  );
  expect(first.read()).toMatchObject({
    originalText: "#12 and #83",
    textStyles: [{ from: 0, to: 3, bold: true }],
    shapeTextBox: first.label.shapeTextBox,
  });
  expect(other.read()).toMatchObject({ originalText: "Item 12" });
  expect(await dialog.findByText("Replacements: 3")).toBeInTheDocument();

  fireEvent.click(dialog.getByRole("button", { name: "Close" }));
  act(() => app.actionManager.executeAction(app.actionManager.actions.undo));
  expect(first.read()).toMatchObject({ originalText: "Item 12 and ITEM 83" });
  expect(second.read()).toMatchObject({ originalText: "Item 4" });
});

it.each([
  { source: "ab abc", regex: /a(b)(c)?/gu, replacement: "$01:$2:$12:$$:$&:$n" },
  {
    source: "ab cd",
    regex: /(?<=a)(?<letter>b)/g,
    replacement: "$<letter>:$<missing>:$\x60:$'",
  },
  { source: "𠮷aa", regex: /(?=a)/gu, replacement: "-" },
])(
  "uses the same matches and replacement tokens as JavaScript for $regex",
  ({ source, regex, replacement }) => {
    const result = findTextMatches({
      texts: [source],
      query: { pattern: regex.source, regex: true, flags: regex.flags },
    });
    expect(result).toHaveProperty("matches");
    if ("error" in result) {
      throw new Error(result.error);
    }
    let offset = 0;
    const parts = [];
    for (const match of result.matches) {
      parts.push(
        source.slice(offset, match.from),
        expandTextReplacement(source, match, replacement, true),
      );
      offset = match.to;
    }
    parts.push(source.slice(offset));
    expect(parts.join("")).toBe(source.replace(regex, replacement));
  },
);

it("saves independently named rules and loads them into the folded text search", async () => {
  const { container } = await render(
    <Excalidraw UIOptions={{ shapeTextOnly: true }} />,
  );
  fireEvent.click(container.querySelector(".default-sidebar-trigger")!);
  const library = await screen.findByText("Replacement rules", {
    selector: "summary",
  });
  fireEvent.click(library);
  const rules = within(library.closest("details")!);
  fireEvent.change(rules.getByRole("textbox", { name: "Rule name" }), {
    target: { value: "Find item number" },
  });
  fireEvent.change(
    rules.getByRole("textbox", { name: "JavaScript regular expression" }),
    { target: { value: "Item (\\d+)" } },
  );
  fireEvent.click(rules.getByRole("button", { name: "Save rule" }));
  fireEvent.change(rules.getByRole("combobox", { name: "Saved rules" }), {
    target: { value: "" },
  });
  fireEvent.change(rules.getByRole("combobox", { name: "Rule type" }), {
    target: { value: "replace" },
  });
  fireEvent.change(rules.getByRole("textbox", { name: "Rule name" }), {
    target: { value: "Prefix number" },
  });
  fireEvent.change(
    rules.getByRole("textbox", { name: "JavaScript replacement template" }),
    { target: { value: "N-$1" } },
  );
  fireEvent.click(rules.getByRole("button", { name: "Save rule" }));

  const { app } = window.h;
  const persisted = restoreAppState(
    clearAppStateForLocalStorage(app.state),
    null,
  ).textReplacementRules;
  expect(persisted).toMatchObject([
    { name: "Find item number", kind: "find", pattern: "Item (\\d+)" },
    { name: "Prefix number", kind: "replace", replacement: "N-$1" },
  ]);

  API.setAppState({ openSidebar: null });
  const [target, other] = loadCards(["Item 12", "Item 34"]);
  new Pointer("mouse").rightClickAt(target.x, target.y);
  fireEvent.click(await screen.findByTestId("findReplaceText"));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Find and replace" }),
  );
  const summary = dialog.getByText("Replacement rules");
  expect(summary.closest("details")).not.toHaveAttribute("open");
  expect(dialog.getByRole("textbox", { name: "Find" })).toHaveValue("");
  fireEvent.click(summary);
  fireEvent.change(dialog.getByRole("combobox", { name: "Find rule" }), {
    target: { value: persisted[0].id },
  });
  fireEvent.change(dialog.getByRole("combobox", { name: "Replacement rule" }), {
    target: { value: persisted[1].id },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Find" }));
  expect(await dialog.findByText("Match 1 of 1")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Replace all" }));
  expect(target.read()).toMatchObject({ originalText: "N-12" });
  expect(other.read()).toMatchObject({ originalText: "Item 34" });
  expect(await dialog.findByText("No matches")).toBeInTheDocument();
});
