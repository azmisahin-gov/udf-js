import type { ParagraphBlock, TableBlock, TableCell } from "@udf-js/core";

export type CellFactory = () => TableCell;
export type ParagraphFactory = () => ParagraphBlock;

/**
 * Inserts a row above or below an existing row. The new row mirrors the
 * template row's cell count and height so rectangular tables stay aligned.
 */
export function insertTableRow(
  table: TableBlock,
  index: number,
  where: "above" | "below",
  createCell: CellFactory
): boolean {
  if (!Number.isSafeInteger(index) || index < 0) return false;

  if (table.rows.length === 0) {
    if (where !== "below" && index !== 0) return false;
    table.rows.push({ cells: [createCell()] });
    return true;
  }

  const template = table.rows[index];
  if (!template) return false;
  const insertAt = where === "above" ? index : index + 1;
  table.rows.splice(insertAt, 0, {
    cells: template.cells.map(() => createCell()),
    ...(template.height !== undefined ? { height: template.height } : {})
  });
  return true;
}

/** Removes a row unless it is the last remaining one. */
export function removeTableRow(table: TableBlock, index: number): boolean {
  if (!Number.isSafeInteger(index) || index < 0 || index >= table.rows.length) return false;
  if (table.rows.length <= 1) return false;
  table.rows.splice(index, 1);
  return true;
}

/**
 * Inserts a column to the left or right of an existing column in every row.
 * `columnWidths` is extended when present so widths stay in sync.
 */
export function insertTableColumn(
  table: TableBlock,
  index: number,
  where: "left" | "right",
  createCell: CellFactory,
  fallbackWidth = 140
): boolean {
  if (!Number.isSafeInteger(index) || index < 0) return false;
  const columnCount = table.rows[0]?.cells.length ?? 0;
  if (table.rows.length === 0 || index >= columnCount) return false;

  const insertAt = where === "left" ? index : index + 1;
  for (const row of table.rows) {
    if (row.cells.length !== columnCount) return false;
    row.cells.splice(insertAt, 0, createCell());
  }

  if (table.columnWidths) {
    const width = table.columnWidths[index] ?? fallbackWidth;
    table.columnWidths.splice(insertAt, 0, width);
  }
  return true;
}

/** Removes a column from every row unless it is the last remaining one. */
export function removeTableColumn(table: TableBlock, index: number): boolean {
  if (!Number.isSafeInteger(index) || index < 0) return false;
  const columnCount = table.rows[0]?.cells.length ?? 0;
  if (columnCount <= 1 || index >= columnCount) return false;
  if (table.rows.some((row) => row.cells.length !== columnCount)) return false;

  for (const row of table.rows) row.cells.splice(index, 1);
  if (table.columnWidths) table.columnWidths.splice(index, 1);
  return true;
}

/** Clears a cell's content back to a single empty paragraph, keeping its styling. */
export function clearTableCell(cell: TableCell, createParagraph: ParagraphFactory): void {
  cell.blocks = [createParagraph()];
}

/**
 * Merges a cell with the cell immediately to its right. Multi-row cells are
 * rejected because their merged region would also affect rows below.
 */
export function mergeTableCellRight(table: TableBlock, rowIndex: number, cellIndex: number): boolean {
  const row = table.rows[rowIndex];
  const cell = row?.cells[cellIndex];
  const next = row?.cells[cellIndex + 1];
  if (!cell || !next) return false;
  if ((cell.rowSpan ?? 1) !== 1 || (next.rowSpan ?? 1) !== 1) return false;

  cell.colSpan = (cell.colSpan ?? 1) + (next.colSpan ?? 1);
  cell.blocks = [...cell.blocks, ...next.blocks];
  row!.cells.splice(cellIndex + 1, 1);
  return true;
}

/**
 * Splits one column off a horizontally merged cell. The new cell is inserted
 * to the right and receives the factory's empty content.
 */
export function splitTableCell(
  table: TableBlock,
  rowIndex: number,
  cellIndex: number,
  createCell: CellFactory
): boolean {
  const row = table.rows[rowIndex];
  const cell = row?.cells[cellIndex];
  if (!cell) return false;
  const colSpan = cell.colSpan ?? 1;
  if (colSpan <= 1 || (cell.rowSpan ?? 1) !== 1) return false;

  cell.colSpan = colSpan - 1;
  row!.cells.splice(cellIndex + 1, 0, createCell());
  return true;
}
