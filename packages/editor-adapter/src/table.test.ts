import { describe, expect, it } from "vitest";
import type { ParagraphBlock, TableBlock, TableCell } from "@udf-js/core";
import {
  clearTableCell,
  insertTableColumn,
  insertTableRow,
  mergeTableCellRight,
  removeTableColumn,
  removeTableRow,
  splitTableCell
} from "./table.js";

const emptyParagraph = (): ParagraphBlock => ({ type: "paragraph", runs: [] });
const emptyCell = (): TableCell => ({ blocks: [emptyParagraph()] });

function table(rows = 2, columns = 2, columnWidths?: number[]): TableBlock {
  return {
    type: "table",
    ...(columnWidths ? { columnWidths } : {}),
    rows: Array.from({ length: rows }, () => ({
      cells: Array.from({ length: columns }, () => emptyCell())
    }))
  };
}

describe("table cell operations", () => {
  it("inserts a row above or below with matching cell count and height", () => {
    const target = table(2, 3);
    target.rows[0]!.height = 30;

    expect(insertTableRow(target, 0, "below", emptyCell)).toBe(true);
    expect(target.rows).toHaveLength(3);
    expect(target.rows[1]!.cells).toHaveLength(3);
    expect(target.rows[1]!.height).toBe(30);

    expect(insertTableRow(target, 0, "above", emptyCell)).toBe(true);
    expect(target.rows).toHaveLength(4);
    expect(target.rows[0]!.cells).toHaveLength(3);
  });

  it("inserts a first row into an empty table", () => {
    const target = table(0, 0);
    expect(insertTableRow(target, 0, "below", emptyCell)).toBe(true);
    expect(target.rows).toHaveLength(1);
    expect(target.rows[0]!.cells).toHaveLength(1);
  });

  it("refuses to remove the last row", () => {
    const target = table(1, 2);
    expect(removeTableRow(target, 0)).toBe(false);
    expect(target.rows).toHaveLength(1);
  });

  it("removes an existing row", () => {
    const target = table(3, 2);
    expect(removeTableRow(target, 1)).toBe(true);
    expect(target.rows).toHaveLength(2);
  });

  it("inserts a column left or right and extends column widths", () => {
    const target = table(2, 2, [100, 200]);

    expect(insertTableColumn(target, 0, "right", emptyCell)).toBe(true);
    expect(target.rows.every((row) => row.cells.length === 3)).toBe(true);
    expect(target.columnWidths).toEqual([100, 100, 200]);

    expect(insertTableColumn(target, 2, "left", emptyCell)).toBe(true);
    expect(target.rows.every((row) => row.cells.length === 4)).toBe(true);
    expect(target.columnWidths).toEqual([100, 100, 200, 200]);
  });

  it("refuses to remove the last column", () => {
    const target = table(2, 1, [100]);
    expect(removeTableColumn(target, 0)).toBe(false);
    expect(target.rows[0]!.cells).toHaveLength(1);
  });

  it("removes a column and its width", () => {
    const target = table(2, 3, [100, 200, 300]);
    expect(removeTableColumn(target, 1)).toBe(true);
    expect(target.rows.every((row) => row.cells.length === 2)).toBe(true);
    expect(target.columnWidths).toEqual([100, 300]);
  });

  it("refuses non-rectangular tables", () => {
    const target = table(2, 2);
    target.rows[1]!.cells.pop();
    expect(removeTableColumn(target, 0)).toBe(false);
    expect(insertTableColumn(target, 0, "right", emptyCell)).toBe(false);
  });

  it("clears a cell to one empty paragraph but keeps its span", () => {
    const cell = emptyCell();
    cell.colSpan = 2;
    cell.blocks.push({ type: "paragraph", runs: [{ type: "text", text: "sil" }] });

    clearTableCell(cell, emptyParagraph);
    expect(cell.colSpan).toBe(2);
    expect(cell.blocks).toEqual([emptyParagraph()]);
  });

  it("merges a cell with the cell to its right", () => {
    const target = table(1, 3, [100, 200, 300]);
    target.rows[0]!.cells[0]!.blocks = [{ type: "paragraph", runs: [{ type: "text", text: "sol" }] }];
    target.rows[0]!.cells[1]!.blocks = [{ type: "paragraph", runs: [{ type: "text", text: "sağ" }] }];

    expect(mergeTableCellRight(target, 0, 0)).toBe(true);
    expect(target.rows[0]!.cells).toHaveLength(2);
    expect(target.rows[0]!.cells[0]!.colSpan).toBe(2);
    expect(target.rows[0]!.cells[0]!.blocks).toHaveLength(2);
    expect(target.columnWidths).toEqual([100, 200, 300]);
  });

  it("refuses unsafe merges and invalid splits", () => {
    const target = table(2, 2);
    expect(mergeTableCellRight(target, 0, 1)).toBe(false);

    target.rows[0]!.cells[0]!.rowSpan = 2;
    expect(mergeTableCellRight(target, 0, 0)).toBe(false);

    target.rows[0]!.cells[0]!.rowSpan = undefined;
    expect(splitTableCell(target, 0, 0, emptyCell)).toBe(false);

    target.rows[0]!.cells[0]!.colSpan = 2;
    expect(splitTableCell(target, 0, 0, emptyCell)).toBe(true);
    expect(target.rows[0]!.cells).toHaveLength(3);
    expect(target.rows[0]!.cells[0]!.colSpan).toBe(1);
    expect(target.rows[0]!.cells[1]!.blocks).toEqual([emptyParagraph()]);
  });
});
