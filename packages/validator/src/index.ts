import type { DocumentBlock, UdfDocument } from "@udf-js/core";

export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  code: string;
  message: string;
  severity: ValidationSeverity;
  path?: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

/** Validates the normalized in-memory model, not an official UDF schema. */
export function validateDocumentModel(document: UdfDocument): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (!document.formatId.trim()) {
    issues.push({
      code: "DOCUMENT_FORMAT_ID_REQUIRED",
      message: "A format identifier is required.",
      severity: "error",
      path: "formatId"
    });
  }

  if (document.page.width <= 0 || document.page.height <= 0) {
    issues.push({
      code: "PAGE_DIMENSIONS_INVALID",
      message: "Page width and height must be positive values.",
      severity: "error",
      path: "page"
    });
  }

  for (const [name, value] of Object.entries(document.page.margins)) {
    if (!Number.isFinite(value) || value < 0) {
      issues.push({
        code: "PAGE_MARGIN_INVALID",
        message: 'Page margin "' + name + '" must be a finite, non-negative number.',
        severity: "error",
        path: "page.margins." + name
      });
    }
  }

  const assetIds = new Set(document.assets.map((asset) => asset.id));
  const validateBlocks = (blocks: DocumentBlock[], path: string, depth: number): void => {
    if (depth > 64) {
      issues.push({
        code: "DOCUMENT_NESTING_TOO_DEEP",
        message: "Document block nesting exceeds 64 levels.",
        severity: "error",
        path
      });
      return;
    }

    blocks.forEach((block, index) => {
      const blockPath = path + "[" + index + "]";
      if (block.type === "paragraph") {
        block.runs.forEach((run, runIndex) => {
          if (typeof run.text !== "string") {
            issues.push({
              code: "TEXT_RUN_INVALID",
              message: "Text run content must be a string.",
              severity: "error",
              path: blockPath + ".runs[" + runIndex + "]"
            });
          }
        });
      }

      if (block.type === "image" && !assetIds.has(block.assetId)) {
        issues.push({
          code: "IMAGE_ASSET_MISSING",
          message: 'Image asset "' + block.assetId + '" was not found in the document asset collection.',
          severity: "error",
          path: blockPath
        });
      }

      if (block.type === "table") {
        block.columnWidths?.forEach((width, widthIndex) => {
          if (!Number.isFinite(width) || width <= 0) {
            issues.push({
              code: "TABLE_COLUMN_WIDTH_INVALID",
              message: "Table column widths must be finite and positive.",
              severity: "error",
              path: blockPath + ".columnWidths[" + widthIndex + "]"
            });
          }
        });

        block.rows.forEach((row, rowIndex) => {
          if (row.height !== undefined && (!Number.isFinite(row.height) || row.height < 0)) {
            issues.push({
              code: "TABLE_ROW_HEIGHT_INVALID",
              message: "Table row height must be finite and non-negative.",
              severity: "error",
              path: blockPath + ".rows[" + rowIndex + "].height"
            });
          }

          row.cells.forEach((cell, cellIndex) => {
            for (const [name, span] of [["colSpan", cell.colSpan], ["rowSpan", cell.rowSpan]] as const) {
              if (span !== undefined && (!Number.isInteger(span) || span < 1 || span > 100)) {
                issues.push({
                  code: "TABLE_CELL_SPAN_INVALID",
                  message: name + " must be an integer from 1 to 100.",
                  severity: "error",
                  path: blockPath + ".rows[" + rowIndex + "].cells[" + cellIndex + "]." + name
                });
              }
            }
            validateBlocks(cell.blocks, blockPath + ".rows[" + rowIndex + "].cells[" + cellIndex + "].blocks", depth + 1);
          });
        });
      }
    });
  };

  validateBlocks(document.header, "header", 0);
  validateBlocks(document.blocks, "blocks", 0);
  validateBlocks(document.footer, "footer", 0);

  return { valid: issues.every((issue) => issue.severity !== "error"), issues };
}
