import type { UdfDocument } from "@udf-js/core";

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
    if (value < 0) {
      issues.push({
        code: "PAGE_MARGIN_NEGATIVE",
        message: `Page margin "${name}" cannot be negative.`,
        severity: "error",
        path: `page.margins.${name}`
      });
    }
  }

  document.blocks.forEach((block, index) => {
    if (block.type === "paragraph") {
      block.runs.forEach((run, runIndex) => {
        if (typeof run.text !== "string") {
          issues.push({
            code: "TEXT_RUN_INVALID",
            message: "Text run content must be a string.",
            severity: "error",
            path: `blocks[${index}].runs[${runIndex}]`
          });
        }
      });
    }

    if (block.type === "image" && !document.assets.some((asset) => asset.id === block.assetId)) {
      issues.push({
        code: "IMAGE_ASSET_MISSING",
        message: `Image asset "${block.assetId}" was not found in the document asset collection.`,
        severity: "error",
        path: `blocks[${index}]`
      });
    }
  });

  return { valid: issues.every((issue) => issue.severity !== "error"), issues };
}
