import type { DocumentBlock, TextRun, UdfDocument } from "@udf-js/core";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderRun(run: TextRun): string {
  let html = escapeHtml(run.text);
  const marks = run.marks;
  if (marks?.bold) html = `<strong>${html}</strong>`;
  if (marks?.italic) html = `<em>${html}</em>`;
  if (marks?.underline) html = `<u>${html}</u>`;

  const styles: string[] = [];
  if (marks?.fontFamily) styles.push(`font-family:${JSON.stringify(marks.fontFamily)}`);
  if (marks?.fontSize) styles.push(`font-size:${marks.fontSize}pt`);
  if (marks?.color) styles.push(`color:${marks.color}`);

  return styles.length ? `<span style="${escapeHtml(styles.join(";"))}">${html}</span>` : html;
}

function renderBlock(block: DocumentBlock): string {
  switch (block.type) {
    case "paragraph": {
      const alignment = block.alignment ? ` style="text-align:${block.alignment}"` : "";
      return `<p${alignment}>${block.runs.map(renderRun).join("") || "&#8203;"}</p>`;
    }
    case "pageBreak":
      return '<div class="udf-page-break" aria-label="Page break"></div>';
    case "table":
      return `<table><tbody>${block.rows.map((row) =>
        `<tr>${row.cells.map((cell) =>
          `<td colspan="${cell.colSpan ?? 1}" rowspan="${cell.rowSpan ?? 1}">${cell.blocks.map(renderBlock).join("")}</td>`
        ).join("")}</tr>`
      ).join("")}</tbody></table>`;
    case "image":
      return `<figure class="udf-image-placeholder" data-asset-id="${escapeHtml(block.assetId)}">${escapeHtml(block.alt ?? "Image asset")}</figure>`;
  }
}

export function renderToHtml(document: UdfDocument): string {
  const landscape = document.page.orientation === "landscape";
  const width = landscape ? document.page.height : document.page.width;
  const height = landscape ? document.page.width : document.page.height;

  return `<article class="udf-document" data-format-id="${escapeHtml(document.formatId)}" style="box-sizing:border-box;width:${width}pt;min-height:${height}pt;padding:${document.page.margins.top}pt ${document.page.margins.right}pt ${document.page.margins.bottom}pt ${document.page.margins.left}pt">${document.blocks.map(renderBlock).join("\n")}</article>`;
}
