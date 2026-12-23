import {
  FONT_FAMILY,
  getFontFamilyString,
  getFontString,
  SVG_NS,
  THEME,
  applyDarkModeFilter,
} from "@excalidraw/common";

import { getRenderEnvironment } from "./renderEnvironment";
import { getLineWidth, normalizeText } from "./textMeasurements";
import { getWrappedTextLines } from "./textWrapping";

import type { RenderEnvironment } from "./renderEnvironment";
import type {
  ExcalidrawElement,
  ExcalidrawRectangleElement,
  Theme,
} from "./types";

export type TableData = Readonly<{
  rows: number;
  columns: number;
  cells: readonly string[];
}>;

export const TABLE_MAX_DIMENSION = 32;
export const TABLE_DEFAULT_CELL_WIDTH = 116;
export const TABLE_DEFAULT_CELL_HEIGHT = 38;
export const TABLE_FONT_SIZE = 16;
export const TABLE_PADDING = 6;
const fontFamily = FONT_FAMILY.Helvetica;
export const TABLE_FONT_FAMILY = getFontFamilyString({ fontFamily });
export const TABLE_FONT = getFontString({
  fontFamily,
  fontSize: TABLE_FONT_SIZE,
});

export const isTableElement = <T extends ExcalidrawElement>(
  element: T | null | undefined,
): element is T & ExcalidrawRectangleElement & { table: TableData } =>
  element?.type === "rectangle" && !!element.table;

export const isTableDimension = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= TABLE_MAX_DIMENSION;

export const restoreTableData = (input: unknown): TableData | undefined => {
  if (!input || typeof input !== "object") {
    return;
  }
  const { rows, columns, cells } = input as Partial<TableData>;
  if (!isTableDimension(rows) || !isTableDimension(columns)) {
    return;
  }
  return {
    rows,
    columns,
    cells: Array.from({ length: rows * columns }, (_, index) =>
      Array.isArray(cells) && typeof cells[index] === "string"
        ? cells[index]
        : "",
    ),
  };
};

type TableLayout = {
  columns: number[];
  rows: number[];
  lines: string[][];
};

const TABLE_MAX_CELL_WIDTH = 360;
const TABLE_LINE_HEIGHT = TABLE_FONT_SIZE * 1.25;
const tableLayouts = new WeakMap<
  RenderEnvironment,
  WeakMap<TableData, TableLayout>
>();

const offsets = (sizes: number[]) => {
  const result = [0];
  for (const size of sizes) {
    result.push(result[result.length - 1] + size);
  }
  return result;
};

const getTableLayout = (table: TableData, environment?: RenderEnvironment) => {
  const env = getRenderEnvironment(environment);
  let cache = tableLayouts.get(env);
  if (!cache) {
    cache = new WeakMap();
    tableLayouts.set(env, cache);
  }
  const existing = cache.get(table);
  if (existing) {
    return existing;
  }

  const columnWidths = Array<number>(table.columns).fill(
    TABLE_DEFAULT_CELL_WIDTH,
  );
  const rowHeights = Array<number>(table.rows).fill(TABLE_DEFAULT_CELL_HEIGHT);
  const values = table.cells.map(normalizeText);
  for (const [index, value] of values.entries()) {
    const column = index % table.columns;
    for (const line of value.split("\n")) {
      if (columnWidths[column] >= TABLE_MAX_CELL_WIDTH) {
        break;
      }
      columnWidths[column] = Math.min(
        TABLE_MAX_CELL_WIDTH,
        Math.max(
          columnWidths[column],
          Math.ceil(getLineWidth(line, TABLE_FONT, env)) +
            2 * TABLE_PADDING +
            1,
        ),
      );
    }
  }
  const lines = values.map((value, index) => {
    if (!value) {
      return [];
    }
    const column = index % table.columns;
    const row = Math.floor(index / table.columns);
    const wrapped = getWrappedTextLines(
      value,
      TABLE_FONT,
      columnWidths[column] - 2 * TABLE_PADDING,
      env,
    ).map((line) => line.text);
    rowHeights[row] = Math.max(
      rowHeights[row],
      wrapped.length * TABLE_LINE_HEIGHT + 2 * TABLE_PADDING,
    );
    return wrapped;
  });

  const layout = {
    columns: offsets(columnWidths),
    rows: offsets(rowHeights),
    lines,
  };
  cache.set(table, layout);
  return layout;
};

export const getTableContentSize = (
  table: TableData,
  environment?: RenderEnvironment,
) => {
  const { rows, columns } = getTableLayout(table, environment);
  return { width: columns[table.columns], height: rows[table.rows] };
};

type TableGeometry = Pick<ExcalidrawRectangleElement, "width" | "height"> & {
  table: TableData;
};

const gridForElement = (
  element: TableGeometry,
  environment?: RenderEnvironment,
) => {
  const layout = getTableLayout(element.table, environment);
  const scaleX = element.width / layout.columns[element.table.columns];
  const scaleY = element.height / layout.rows[element.table.rows];
  return {
    x: layout.columns.map((value) => value * scaleX),
    y: layout.rows.map((value) => value * scaleY),
    lines: layout.lines,
    textScale: Math.min(1, scaleX, scaleY),
  };
};

export const getTableGridLines = (
  element: TableGeometry,
  environment?: RenderEnvironment,
) => {
  const { x, y } = gridForElement(element, environment);
  const lines: [number, number, number, number][] = [];
  for (const column of x.slice(1, -1)) {
    lines.push([column, 0, column, element.height]);
  }
  for (const row of y.slice(1, -1)) {
    lines.push([0, row, element.width, row]);
  }
  return lines;
};

export const getTableCellIndex = (
  element: TableGeometry,
  localX: number,
  localY: number,
  environment?: RenderEnvironment,
) => {
  const { x, y } = gridForElement(element, environment);
  const interval = (boundaries: number[], position: number) => {
    const next = boundaries.findIndex(
      (edge, index) => index > 0 && edge > position,
    );
    return next === -1 ? boundaries.length - 2 : next - 1;
  };
  return interval(y, localY) * element.table.columns + interval(x, localX);
};

export const getTableCellText = (
  element: TableGeometry,
  environment?: RenderEnvironment,
) => {
  const { x, y, lines, textScale } = gridForElement(element, environment);
  if (textScale <= 0) {
    return [];
  }
  const padding = TABLE_PADDING * textScale;
  return lines.flatMap((cellLines, index) => {
    if (!cellLines.length) {
      return [];
    }
    const column = index % element.table.columns;
    const row = Math.floor(index / element.table.columns);
    return [
      {
        x: x[column] + padding,
        y: y[row] + padding,
        width: x[column + 1] - x[column] - 2 * padding,
        height: y[row + 1] - y[row] - 2 * padding,
        lines: cellLines,
        fontSize: TABLE_FONT_SIZE * textScale,
        lineHeight: TABLE_LINE_HEIGHT * textScale,
      },
    ];
  });
};

export const appendTableToSvg = (
  outline: SVGElement,
  element: ExcalidrawRectangleElement & { table: TableData },
  opacity: number,
  theme: Theme,
  environment?: RenderEnvironment,
) => {
  const doc = outline.ownerDocument;
  const dark = theme === THEME.DARK;
  const table = doc.createElementNS(SVG_NS, "g");
  table.appendChild(outline);

  const content = doc.createElementNS(SVG_NS, "g");
  content.setAttribute(
    "opacity",
    String(
      opacity * (element.backgroundOpacity != null ? element.opacity / 100 : 1),
    ),
  );
  const grid = doc.createElementNS(SVG_NS, "path");
  grid.setAttribute(
    "d",
    getTableGridLines(element, environment)
      .map(([x1, y1, x2, y2]) => ["M", x1, y1, "L", x2, y2].join(" "))
      .join(" "),
  );
  grid.setAttribute("fill", "none");
  grid.setAttribute("stroke", applyDarkModeFilter(element.strokeColor, dark));
  grid.setAttribute("stroke-width", String(element.strokeWidth));
  content.appendChild(grid);

  for (const cell of getTableCellText(element, environment)) {
    const box = doc.createElementNS(SVG_NS, "svg");
    box.setAttribute("x", String(cell.x));
    box.setAttribute("y", String(cell.y));
    box.setAttribute("width", String(cell.width));
    box.setAttribute("height", String(cell.height));
    box.setAttribute("overflow", "hidden");
    const text = doc.createElementNS(SVG_NS, "text");
    text.setAttribute("fill", applyDarkModeFilter("#000000", dark));
    text.setAttribute("font-family", TABLE_FONT_FAMILY);
    text.setAttribute("font-size", String(cell.fontSize));
    text.style.whiteSpace = "pre";
    cell.lines.forEach((line, index) => {
      const span = doc.createElementNS(SVG_NS, "tspan");
      span.setAttribute("x", "0");
      span.setAttribute("y", String(cell.lineHeight * (index + 0.8)));
      span.textContent = line;
      text.appendChild(span);
    });
    box.appendChild(text);
    content.appendChild(box);
  }
  table.appendChild(content);
  return table;
};
