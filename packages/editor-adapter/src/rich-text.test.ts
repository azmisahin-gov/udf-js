import { describe, expect, it } from "vitest";
import type { ParagraphRun } from "@udf-js/core";
import { replaceInRuns, runsToHtml, splitRuns } from "./rich-text.js";

describe("runsToHtml", () => {
  it("escapes HTML-sensitive characters", () => {
    expect(runsToHtml([{ type: "text", text: '<a href="x">&</a>' }])).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;"
    );
  });

  it("wraps marked runs in styled spans", () => {
    const html = runsToHtml([
      { type: "text", text: "Kalın", marks: { bold: true } },
      { type: "text", text: " ve ", marks: { italic: true, underline: true } },
      { type: "text", text: "düz" }
    ]);
    expect(html).toBe(
      '<span style="font-weight:700">Kalın</span>' +
      '<span style="font-style:italic;text-decoration:underline"> ve </span>' +
      "düz"
    );
  });

  it("renders empty runs as an empty paragraph", () => {
    expect(runsToHtml([])).toBe("");
    expect(runsToHtml([{ type: "text", text: "" }])).toBe("");
  });

  it("renders tab runs with preserved whitespace", () => {
    expect(runsToHtml([{ type: "tab", text: "\t" }])).toBe(
      '<span class="udf-tab" style="white-space:pre">\t</span>'
    );
  });

  it("maps font, size and color marks", () => {
    expect(runsToHtml([{
      type: "text",
      text: "x",
      marks: { fontFamily: "Times New Roman", fontSize: 12, color: "#ff0000", background: "#ffff00" }
    }])).toBe(
      '<span style="font-family:Times New Roman;font-size:12pt;color:#ff0000;background-color:#ffff00">x</span>'
    );
  });
});

describe("replaceInRuns", () => {
  it("replaces literal text inside a run and keeps its marks", () => {
    const result = replaceInRuns([{ type: "text", text: "Merhaba dünya", marks: { bold: true } }], "dünya", "dostum");
    expect(result.count).toBe(1);
    expect(result.runs).toEqual([
      { type: "text", text: "Merhaba ", marks: { bold: true } },
      { type: "text", text: "dostum", marks: { bold: true } }
    ]);
  });

  it("counts and replaces every occurrence", () => {
    const result = replaceInRuns([{ type: "text", text: "a a a" }], "a", "b");
    expect(result.count).toBe(3);
    expect(result.runs.map((run) => run.text).join("")).toBe("b b b");
  });

  it("deletes matches when the replacement is empty", () => {
    const result = replaceInRuns([{ type: "text", text: "kırmızı kalem" }], "kırmızı ", "");
    expect(result.count).toBe(1);
    expect(result.runs.map((run) => run.text).join("")).toBe("kalem");
  });

  it("returns unchanged runs for an empty search", () => {
    const runs = [{ type: "text" as const, text: "metin" }];
    const result = replaceInRuns(runs, "", "x");
    expect(result.count).toBe(0);
    expect(result.runs).toEqual(runs);
  });

  it("leaves tab runs untouched", () => {
    const result = replaceInRuns([{ type: "tab", text: "\t" }, { type: "text", text: "a" }], "a", "b");
    expect(result.runs[0]).toEqual({ type: "tab", text: "\t" });
    expect(result.runs[1]).toEqual({ type: "text", text: "b" });
  });
});

describe("splitRuns", () => {
  const runs: ParagraphRun[] = [
    { type: "text", text: "Mer", marks: { bold: true } },
    { type: "text", text: "haba", marks: { italic: true } }
  ];

  it("splits inside a run and keeps marks on both sides", () => {
    const [left, right] = splitRuns(runs, 5);
    expect(left).toEqual([
      { type: "text", text: "Mer", marks: { bold: true } },
      { type: "text", text: "ha", marks: { italic: true } }
    ]);
    expect(right).toEqual([{ type: "text", text: "ba", marks: { italic: true } }]);
  });

  it("splits exactly at a run boundary", () => {
    const [left, right] = splitRuns(runs, 3);
    expect(left).toEqual([{ type: "text", text: "Mer", marks: { bold: true } }]);
    expect(right).toEqual([{ type: "text", text: "haba", marks: { italic: true } }]);
  });

  it("handles offsets at the start and end", () => {
    const [emptyLeft, allRight] = splitRuns(runs, 0);
    expect(emptyLeft).toEqual([]);
    expect(allRight).toEqual(runs);

    const [allLeft, emptyRight] = splitRuns(runs, 7);
    expect(allLeft).toEqual(runs);
    expect(emptyRight).toEqual([]);
  });

  it("does not mutate the source runs", () => {
    const copy = structuredClone(runs);
    splitRuns(runs, 4);
    expect(runs).toEqual(copy);
  });
});
