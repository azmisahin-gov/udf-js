import { describe, expect, it } from "vitest";
import { createDocument } from "@udf-js/core";
import { renderToHtml } from "./index.js";

describe("renderToHtml", () => {
  it("renders page sections, rich paragraph marks and table formatting", () => {
    const document = createDocument();
    document.header.push({
      type: "paragraph",
      alignment: "center",
      runs: [{ type: "text", text: "Üst bilgi", marks: { bold: true, strikethrough: true, background: "#ffff00" } }]
    });
    document.blocks.push({
      type: "paragraph",
      alignment: "justify",
      leftIndent: 12,
      spaceAfter: 6,
      runs: [{ type: "text", text: "Ana metin", marks: { italic: true, subscript: true, color: "#112233" } }]
    });
    document.blocks.push({
      type: "table",
      columnWidths: [120, 180],
      rows: [{
        height: 24,
        cells: [{
          verticalAlign: "middle",
          backgroundColor: "#eeeeee",
          border: { width: 1, style: "solid", color: "#000000", edges: ["top", "bottom"] },
          blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Hücre" }] }]
        }]
      }]
    });
    document.footer.push({
      type: "paragraph",
      runs: [{ type: "text", text: "Alt bilgi", marks: { superscript: true } }]
    });

    const html = renderToHtml(document);
    expect(html).toContain('class="udf-header"');
    expect(html).toContain('class="udf-footer"');
    expect(html).toContain("<s>");
    expect(html).toContain("<sub>");
    expect(html).toContain("background-color:#ffff00");
    expect(html).toContain("text-align:justify");
    expect(html).toContain("margin-left:12pt");
    expect(html).toContain("vertical-align:middle");
    expect(html).toContain("border-top:1pt solid #000000");
    expect(html).toContain("width:120pt");
  });
});
