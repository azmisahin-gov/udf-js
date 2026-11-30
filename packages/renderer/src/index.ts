import type { DocumentBlock, ParagraphRun, UdfDocument } from "@udf-js/core";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderRun(run: ParagraphRun): string {
  if (run.type === "tab") return '<span class="udf-tab" style="white-space:pre">' + "\t" + "</span>";
  let html = escapeHtml(run.text);
  const marks = run.marks;
  if (marks?.bold) html = "<strong>" + html + "</strong>";
  if (marks?.italic) html = "<em>" + html + "</em>";
  if (marks?.underline) html = "<u>" + html + "</u>";
  if (marks?.strikethrough) html = "<s>" + html + "</s>";
  if (marks?.subscript) html = "<sub>" + html + "</sub>";
  if (marks?.superscript) html = "<sup>" + html + "</sup>";

  const styles: string[] = [];
  if (marks?.fontFamily) styles.push("font-family:" + JSON.stringify(marks.fontFamily));
  if (marks?.fontSize) styles.push("font-size:" + marks.fontSize + "pt");
  if (marks?.color) styles.push("color:" + marks.color);
  if (marks?.background) styles.push("background-color:" + marks.background);

  return styles.length ? '<span style="' + escapeHtml(styles.join(";")) + '">' + html + "</span>" : html;
}

function renderParagraphStyle(block: Extract<DocumentBlock, { type: "paragraph" }>): string {
  const styles: string[] = [];
  if (block.alignment) styles.push("text-align:" + block.alignment);
  if (block.leftIndent !== undefined) styles.push("margin-left:" + block.leftIndent + "pt");
  if (block.rightIndent !== undefined) styles.push("margin-right:" + block.rightIndent + "pt");
  if (block.firstLineIndent !== undefined) styles.push("text-indent:" + block.firstLineIndent + "pt");
  if (block.lineSpacing !== undefined) styles.push("line-height:" + block.lineSpacing);
  if (block.spaceBefore !== undefined) styles.push("margin-top:" + block.spaceBefore + "pt");
  if (block.spaceAfter !== undefined) styles.push("margin-bottom:" + block.spaceAfter + "pt");
  return styles.length ? ' style="' + escapeHtml(styles.join(";")) + '"' : "";
}

function borderCss(border: import("@udf-js/core").TableBorder | undefined): string | undefined {
  if (!border) return undefined;
  return border.width + "pt " + border.style + " " + (border.color ?? "#555555");
}

function renderBlock(block: DocumentBlock, inheritedBorder?: import("@udf-js/core").TableBorder): string {
  switch (block.type) {
    case "paragraph":
      return "<p" + renderParagraphStyle(block) + ">" + block.runs.map(renderRun).join("") + "</p>";
    case "pageBreak":
      return '<div class="udf-page-break" aria-label="Page break"></div>';
    case "table": {
      const colgroup = block.columnWidths?.length
        ? "<colgroup>" + block.columnWidths.map((width) => '<col style="width:' + width + 'pt">').join("") + "</colgroup>"
        : "";
      return "<table>" + colgroup + "<tbody>" + block.rows.map((row) =>
        '<tr' + (row.height !== undefined ? ' style="height:' + row.height + 'pt"' : "") + ">" +
        row.cells.map((cell) => {
          const styles: string[] = [];
          if (cell.verticalAlign) styles.push("vertical-align:" + (cell.verticalAlign === "middle" ? "middle" : cell.verticalAlign));
          if (cell.backgroundColor) styles.push("background-color:" + cell.backgroundColor);
          if (cell.borders) {
            for (const edge of ["top", "right", "bottom", "left"] as const) {
              const edgeBorder = borderCss(cell.borders[edge] as import("@udf-js/core").TableBorder | undefined);
              if (edgeBorder) styles.push("border-" + edge + ":" + edgeBorder);
            }
          } else {
            const edgeBorder = borderCss(cell.border ?? inheritedBorder);
            if (edgeBorder) {
              const edges = cell.border?.edges ?? inheritedBorder?.edges ?? ["top", "right", "bottom", "left"];
              for (const edge of edges) styles.push("border-" + edge + ":" + edgeBorder);
            }
          }
          const style = styles.length ? ' style="' + escapeHtml(styles.join(";")) + '"' : "";
          return '<td colspan="' + (cell.colSpan ?? 1) + '" rowspan="' + (cell.rowSpan ?? 1) + '"' + style + ">" +
            cell.blocks.map((nested) => renderBlock(nested, cell.border ?? block.border)).join("") + "</td>";
        }).join("") + "</tr>"
      ).join("") + "</tbody></table>";
    }
    case "image":
      return '<figure class="udf-image-placeholder" data-asset-id="' + escapeHtml(block.assetId) + '">' +
        escapeHtml(block.alt ?? "Image asset") + "</figure>";
  }
}

function renderPageNumberPlaceholder(attributes: Readonly<Record<string, string>>, section: string): string {
  const spec = attributes["pageNumber-spec"];
  if (!spec) return "";
  const before = attributes["pageNumber-foreStr"] ?? "";
  const after = attributes["pageNumber-afterStr"] ?? "";
  return '<span class="udf-page-number" data-section="' + section + '" data-spec="' + escapeHtml(spec) + '">' +
    escapeHtml(before) + "[Sayfa numarası]" + escapeHtml(after) + "</span>";
}

export function renderToHtml(document: UdfDocument): string {
  const landscape = document.page.orientation === "landscape";
  const width = landscape ? document.page.height : document.page.width;
  const height = landscape ? document.page.width : document.page.height;
  const header = document.header.length || Object.keys(document.headerAttributes).length
    ? '<header class="udf-header">' + document.header.map((block) => renderBlock(block)).join("\n") +
      renderPageNumberPlaceholder(document.headerAttributes, "header") + "</header>"
    : "";
  const footer = document.footer.length || Object.keys(document.footerAttributes).length
    ? '<footer class="udf-footer">' + document.footer.map((block) => renderBlock(block)).join("\n") +
      renderPageNumberPlaceholder(document.footerAttributes, "footer") + "</footer>"
    : "";

  return '<article class="udf-document" data-format-id="' + escapeHtml(document.formatId) +
    '" style="box-sizing:border-box;width:' + width + "pt;min-height:" + height + "pt;padding:" +
    document.page.margins.top + "pt " + document.page.margins.right + "pt " +
    document.page.margins.bottom + "pt " + document.page.margins.left + 'pt">' +
    header + document.blocks.map((block) => renderBlock(block)).join("\n") + footer + "</article>";
}
