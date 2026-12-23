import { ContextMenu as ContextMenuPrimitive } from "radix-ui";
import { useCallback, useRef, useState } from "react";

import {
  getTableContentSize,
  isTableDimension,
  isTableElement,
  newElementWith,
  TABLE_MAX_DIMENSION,
  updateBoundElements,
} from "@excalidraw/element";
import { CaptureUpdateAction } from "@excalidraw/history";

import { t } from "../i18n";

import { useApp } from "./App.context";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { FilledButton } from "./FilledButton";

import "./TableDialogs.scss";

const PICKER_SIZE = 12;
const DIMENSION_KEYS = {
  ArrowUp: -PICKER_SIZE,
  ArrowDown: PICKER_SIZE,
  ArrowLeft: -1,
  ArrowRight: 1,
} as const;

export const InsertTableDialog = () => {
  const app = useApp();
  const [rows, setRows] = useState("3");
  const [columns, setColumns] = useState("3");
  const [preview, setPreview] = useState<{
    rows: number;
    columns: number;
  } | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const selected = preview ?? { rows: Number(rows), columns: Number(columns) };
  const valid =
    isTableDimension(Number(rows)) && isTableDimension(Number(columns));
  const close = () => app.setOpenDialog(null);

  return (
    <Dialog title={t("table.insert")} size="small" onCloseRequest={close}>
      <form
        className="TableDialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) {
            app.insertTable(Number(rows), Number(columns));
          }
        }}
      >
        <div
          className="TableDialog__picker"
          role="group"
          aria-label={t("table.insert")}
          onPointerLeave={() => setPreview(null)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setPreview(null);
            }
          }}
        >
          {Array.from({ length: PICKER_SIZE ** 2 }, (_, index) => {
            const row = Math.floor(index / PICKER_SIZE) + 1;
            const column = (index % PICKER_SIZE) + 1;
            const selectedCell =
              row <= selected.rows && column <= selected.columns;
            const size = { rows: row, columns: column };
            return (
              <button
                key={index}
                type="button"
                tabIndex={focusIndex === index ? 0 : -1}
                data-choice={index}
                data-highlighted={selectedCell}
                aria-label={t("table.size", size)}
                title={t("table.size", size)}
                onPointerEnter={() => setPreview(size)}
                onFocus={() => {
                  setFocusIndex(index);
                  setPreview(size);
                }}
                onKeyDown={(event) => {
                  const step =
                    DIMENSION_KEYS[event.key as keyof typeof DIMENSION_KEYS];
                  if (step === undefined) {
                    return;
                  }
                  event.preventDefault();
                  event.stopPropagation();
                  const next = index + step;
                  if (
                    (step === -1 && column === 1) ||
                    (step === 1 && column === PICKER_SIZE)
                  ) {
                    return;
                  }
                  event.currentTarget.parentElement
                    ?.querySelector<HTMLButtonElement>(
                      '[data-choice="' + next + '"]',
                    )
                    ?.focus();
                }}
                onClick={() => app.insertTable(row, column)}
              />
            );
          })}
        </div>
        <output className="TableDialog__size">
          {t("table.size", selected)}
        </output>
        <div className="TableDialog__fields">
          <label>
            {t("table.rows")}
            <input
              type="number"
              required
              min={1}
              max={TABLE_MAX_DIMENSION}
              value={rows}
              onChange={(event) => setRows(event.currentTarget.value)}
            />
          </label>
          <label>
            {t("table.columns")}
            <input
              type="number"
              required
              min={1}
              max={TABLE_MAX_DIMENSION}
              value={columns}
              onChange={(event) => setColumns(event.currentTarget.value)}
            />
          </label>
        </div>
        <div className="TableDialog__actions">
          <FilledButton color="muted" variant="outlined" onClick={close}>
            {t("buttons.cancel")}
          </FilledButton>
          <Button type="submit" onSelect={() => {}} disabled={!valid}>
            {t("table.insert")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};

const cellName = (row: number, column: number) => `${row}:${column}`;

export const EditTableDialog = ({
  elementId,
  cellIndex = 0,
}: {
  elementId: string;
  cellIndex?: number;
}) => {
  const app = useApp();
  const [initial] = useState(() => {
    const element = app.scene.getNonDeletedElement(elementId);
    return isTableElement(element) ? element.table : null;
  });
  const [rows, setRows] = useState(() =>
    Array.from({ length: initial?.rows ?? 0 }, (_, index) => index),
  );
  const [columns, setColumns] = useState(() =>
    Array.from({ length: initial?.columns ?? 0 }, (_, index) => index),
  );
  const [selected, setSelected] = useState(() => ({
    row: Math.min(
      (initial?.rows ?? 1) - 1,
      Math.max(0, Math.floor(cellIndex / (initial?.columns ?? 1))),
    ),
    column: Math.min(
      (initial?.columns ?? 1) - 1,
      Math.max(0, cellIndex % (initial?.columns ?? 1)),
    ),
  }));
  const [menuCell, setMenuCell] = useState(selected);
  const nextAxisId = useRef(
    Math.max(initial?.rows ?? 0, initial?.columns ?? 0),
  );
  const form = useRef<HTMLFormElement>(null);
  const menuInput = useRef<HTMLTextAreaElement | null>(null);
  const focusPending = useRef(true);
  const focusInitial = useCallback((node: HTMLTextAreaElement | null) => {
    if (node && focusPending.current) {
      focusPending.current = false;
      node.focus();
    }
  }, []);
  const close = () => {
    app.setOpenDialog(null);
    app.focusContainer();
  };
  if (!initial) {
    return null;
  }

  const selectedRow = rows.indexOf(selected.row);
  const selectedColumn = columns.indexOf(selected.column);
  const rowLabel = t("table.deleteRow", { row: selectedRow + 1 });
  const columnLabel = t("table.deleteColumn", { column: selectedColumn + 1 });

  const add = (axis: "row" | "column", target = selected) => {
    const isRow = axis === "row";
    const values = isRow ? rows : columns;
    const position = values.indexOf(target[axis]);
    if (values.length >= TABLE_MAX_DIMENSION || position < 0) {
      return;
    }
    const member = nextAxisId.current++;
    (isRow ? setRows : setColumns)([
      ...values.slice(0, position + 1),
      member,
      ...values.slice(position + 1),
    ]);
    setSelected({ ...target, [axis]: member });
  };

  const originalCellIndex = (row: number, column: number) =>
    row < initial.rows && column < initial.columns
      ? row * initial.columns + column
      : -1;

  const remove = (axis: "row" | "column", target = selected) => {
    const isRow = axis === "row";
    const values = isRow ? rows : columns;
    const position = values.indexOf(target[axis]);
    if (values.length <= 1 || position < 0) {
      return;
    }
    const remaining = values.filter((_, index) => index !== position);
    const next = remaining[Math.min(position, remaining.length - 1)];
    (isRow ? setRows : setColumns)(remaining);
    setSelected((cell) => ({ ...cell, [axis]: next }));
  };

  const handleClipboard = async (action: "cut" | "copy" | "paste") => {
    const input = menuInput.current;
    if (!input) {
      return;
    }
    const { selectionStart, selectionEnd, value } = input;
    const clipboard = app.ownerWindow.navigator.clipboard;
    try {
      if (action !== "paste") {
        await clipboard.writeText(value.slice(selectionStart, selectionEnd));
      }
      if (action === "cut" || action === "paste") {
        const insert = action === "paste" ? await clipboard.readText() : "";
        if (input.isConnected && input.value === value) {
          input.setRangeText(insert, selectionStart, selectionEnd, "end");
          input.dispatchEvent(
            new app.ownerWindow.Event("input", { bubbles: true }),
          );
        }
      }
    } catch {
      app.api.setToast({ message: t("table.clipboardUnavailable") });
    }
  };

  return (
    <Dialog
      title={t("table.edit")}
      size="wide"
      autofocus={false}
      draggable
      suppressContextMenu
      closeOnClickOutside={false}
      onCloseRequest={close}
    >
      <ContextMenuPrimitive.Root modal={false}>
        <ContextMenuPrimitive.Trigger asChild>
          <form
            ref={form}
            className="TableDialog"
            onContextMenuCapture={(event) => {
              const target = event.target as HTMLElement;
              const cell = target.closest<HTMLElement>(
                "[data-row], [data-column]",
              );
              const targetCell = {
                row:
                  cell?.dataset.row === undefined
                    ? selected.row
                    : Number(cell.dataset.row),
                column:
                  cell?.dataset.column === undefined
                    ? selected.column
                    : Number(cell.dataset.column),
              };
              setMenuCell(targetCell);
              setSelected(targetCell);
              menuInput.current = target.closest("textarea");
            }}
            onSubmit={(event) => {
              event.preventDefault();
              const element = app.scene.getNonDeletedElement(elementId);
              if (
                !isTableElement(element) ||
                element.locked ||
                app.state.viewModeEnabled ||
                !app.isInteractionEnabled() ||
                element.table.rows !== initial.rows ||
                element.table.columns !== initial.columns
              ) {
                close();
                return;
              }
              const data = new app.ownerWindow.FormData(event.currentTarget);
              const cells = rows.flatMap((row) =>
                columns.map((column) => {
                  const index = originalCellIndex(row, column);
                  const value = data.get(cellName(row, column));
                  return typeof value === "string" &&
                    value !== (initial.cells[index] ?? "")
                    ? value
                    : element.table.cells[index] ?? "";
                }),
              );
              const table = {
                rows: rows.length,
                columns: columns.length,
                cells,
              };
              const { width, height } = getTableContentSize(
                table,
                app.renderEnvironment,
              );
              if (
                table.rows === element.table.rows &&
                table.columns === element.table.columns &&
                cells.every(
                  (value, index) => value === element.table.cells[index],
                ) &&
                width === element.width &&
                height === element.height
              ) {
                close();
                return;
              }
              // Keep the rotated top-left corner fixed while fitting the contents.
              const dx = (width - element.width) / 2;
              const dy = (height - element.height) / 2;
              const cos = Math.cos(element.angle);
              const sin = Math.sin(element.angle);
              const next = newElementWith(element, {
                table,
                width,
                height,
                x: element.x + (cos - 1) * dx - sin * dy,
                y: element.y + sin * dx + (cos - 1) * dy,
              });
              updateBoundElements(next, app.scene, {
                changedElements: new Map([[next.id, next]]),
                renderEnvironment: app.renderEnvironment,
              });
              app.api.updateScene({
                elements: app.scene
                  .getElementsIncludingDeleted()
                  .map((current) => (current.id === next.id ? next : current)),
                appState: { openDialog: null },
                captureUpdate: CaptureUpdateAction.IMMEDIATELY,
              });
              app.focusContainer();
            }}
          >
            <div className="TableDialog__editor">
              <table>
                <thead>
                  <tr>
                    <td />
                    {columns.map((column, position) => (
                      <th key={column} scope="col" data-column={column}>
                        <button
                          type="button"
                          aria-label={t("table.selectColumn", {
                            column: position + 1,
                          })}
                          aria-pressed={selected.column === column}
                          onClick={() =>
                            setSelected((cell) => ({ ...cell, column }))
                          }
                        >
                          {position + 1}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, rowPosition) => (
                    <tr key={row}>
                      <th scope="row" data-row={row}>
                        <button
                          type="button"
                          aria-label={t("table.selectRow", {
                            row: rowPosition + 1,
                          })}
                          aria-pressed={selected.row === row}
                          onClick={() =>
                            setSelected((cell) => ({ ...cell, row }))
                          }
                        >
                          {rowPosition + 1}
                        </button>
                      </th>
                      {columns.map((column, columnPosition) => {
                        const value =
                          initial.cells[originalCellIndex(row, column)] ?? "";
                        return (
                          <td key={column} data-row={row} data-column={column}>
                            <div
                              className="TableDialog__cell"
                              data-value={value}
                            >
                              <textarea
                                name={cellName(row, column)}
                                defaultValue={value}
                                aria-label={t("table.cell", {
                                  row: rowPosition + 1,
                                  column: columnPosition + 1,
                                })}
                                onFocus={() => setSelected({ row, column })}
                                onInput={(event) => {
                                  const input = event.currentTarget;
                                  input.parentElement!.dataset.value =
                                    input.value;
                                }}
                                ref={
                                  rowPosition * columns.length +
                                    columnPosition ===
                                  cellIndex
                                    ? focusInitial
                                    : undefined
                                }
                              />
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="TableDialog__footer">
              <div className="TableDialog__actions">
                <FilledButton
                  variant="outlined"
                  color="muted"
                  disabled={rows.length >= TABLE_MAX_DIMENSION}
                  onClick={() => add("row")}
                >
                  {t("table.addRowBelow", { row: selectedRow + 1 })}
                </FilledButton>
                <FilledButton
                  variant="outlined"
                  color="muted"
                  disabled={columns.length >= TABLE_MAX_DIMENSION}
                  onClick={() => add("column")}
                >
                  {t("table.addColumnRight", { column: selectedColumn + 1 })}
                </FilledButton>
                <FilledButton
                  variant="outlined"
                  color="muted"
                  disabled={rows.length <= 1}
                  onClick={() => remove("row")}
                >
                  {rowLabel}
                </FilledButton>
                <FilledButton
                  variant="outlined"
                  color="muted"
                  disabled={columns.length <= 1}
                  onClick={() => remove("column")}
                >
                  {columnLabel}
                </FilledButton>
              </div>
              <div className="TableDialog__actions">
                <FilledButton variant="outlined" color="muted" onClick={close}>
                  {t("buttons.cancel")}
                </FilledButton>
                <Button type="submit" onSelect={() => {}}>
                  {t("buttons.confirm")}
                </Button>
              </div>
            </div>
          </form>
        </ContextMenuPrimitive.Trigger>
        <ContextMenuPrimitive.Portal
          container={form.current?.closest(".excalidraw-modal-container")}
        >
          <ContextMenuPrimitive.Content
            className="TableDialog__context"
            collisionPadding={8}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {menuInput.current && (
              <>
                <ContextMenuPrimitive.Item
                  onSelect={() => void handleClipboard("cut")}
                >
                  {t("labels.cut")}
                </ContextMenuPrimitive.Item>
                <ContextMenuPrimitive.Item
                  onSelect={() => void handleClipboard("copy")}
                >
                  {t("labels.copy")}
                </ContextMenuPrimitive.Item>
                <ContextMenuPrimitive.Item
                  onSelect={() => void handleClipboard("paste")}
                >
                  {t("labels.paste")}
                </ContextMenuPrimitive.Item>
                <ContextMenuPrimitive.Separator />
              </>
            )}
            <ContextMenuPrimitive.Item
              disabled={rows.length >= TABLE_MAX_DIMENSION}
              onSelect={() => add("row", menuCell)}
            >
              {t("table.addRowBelow", { row: rows.indexOf(menuCell.row) + 1 })}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Item
              disabled={columns.length >= TABLE_MAX_DIMENSION}
              onSelect={() => add("column", menuCell)}
            >
              {t("table.addColumnRight", {
                column: columns.indexOf(menuCell.column) + 1,
              })}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Separator />
            <ContextMenuPrimitive.Item
              disabled={rows.length <= 1}
              onSelect={() => remove("row", menuCell)}
            >
              {t("table.deleteRow", { row: rows.indexOf(menuCell.row) + 1 })}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Item
              disabled={columns.length <= 1}
              onSelect={() => remove("column", menuCell)}
            >
              {t("table.deleteColumn", {
                column: columns.indexOf(menuCell.column) + 1,
              })}
            </ContextMenuPrimitive.Item>
          </ContextMenuPrimitive.Content>
        </ContextMenuPrimitive.Portal>
      </ContextMenuPrimitive.Root>
    </Dialog>
  );
};
