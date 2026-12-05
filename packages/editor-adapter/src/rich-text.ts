import type { ParagraphRun, TextMarks } from "@udf-js/core";

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;"
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/gu, (character) => HTML_ESCAPES[character]!);
}

/** Maps model marks to the inline CSS used by the contentEditable view. */
export function marksToCss(marks: TextMarks | undefined): string {
  if (!marks) return "";
  const styles: string[] = [];
  if (marks.bold) styles.push("font-weight:700");
  if (marks.italic) styles.push("font-style:italic");
  const decoration = [
    marks.underline ? "underline" : "",
    marks.strikethrough ? "line-through" : ""
  ].filter(Boolean).join(" ");
  if (decoration) styles.push("text-decoration:" + decoration);
  if (marks.fontFamily) styles.push("font-family:" + marks.fontFamily);
  if (marks.fontSize !== undefined) styles.push("font-size:" + marks.fontSize + "pt");
  if (marks.color) styles.push("color:" + marks.color);
  if (marks.background) styles.push("background-color:" + marks.background);
  if (marks.subscript) styles.push("vertical-align:sub");
  if (marks.superscript) styles.push("vertical-align:super");
  return styles.join(";");
}

/** Serializes paragraph runs to the inner HTML of an editable paragraph. */
export function runsToHtml(runs: readonly ParagraphRun[]): string {
  return runs.map((run) => {
    if (!run.text) return "";
    if (run.type === "tab") {
      return '<span class="udf-tab" style="white-space:pre">\t</span>';
    }
    const text = escapeHtml(run.text.replace(/\r?\n/gu, " "));
    const css = marksToCss(run.marks);
    return css ? '<span style="' + escapeHtml(css) + '">' + text + "</span>" : text;
  }).join("");
}

export interface RunReplacement {
  runs: ParagraphRun[];
  count: number;
}

/**
 * Replaces literal text inside individual runs, preserving each run's marks.
 * Matches that span multiple runs are not found; this keeps replacement
 * non-destructive to formatting.
 */
export function replaceInRuns(
  runs: readonly ParagraphRun[],
  search: string,
  replacement: string
): RunReplacement {
  if (!search) return { runs: runs.map((run) => ({ ...run })), count: 0 };

  let count = 0;
  const next: ParagraphRun[] = [];
  for (const run of runs) {
    if (run.type !== "text" || !run.text.includes(search)) {
      next.push({ ...run });
      continue;
    }

    const parts = run.text.split(search);
    count += parts.length - 1;
    parts.forEach((part, index) => {
      if (part) next.push({ ...run, text: part });
      if (index < parts.length - 1 && replacement) next.push({ ...run, text: replacement });
    });
  }

  return { runs: next, count };
}

/**
 * Splits runs at a UTF-16 offset, preserving each run's marks on both sides.
 * Returns the runs before and after the offset.
 */
export function splitRuns(
  runs: readonly ParagraphRun[],
  offset: number
): [ParagraphRun[], ParagraphRun[]] {
  const left: ParagraphRun[] = [];
  const right: ParagraphRun[] = [];
  const limit = Math.max(0, offset);
  let index = 0;

  for (const run of runs) {
    const start = index;
    const end = index + run.text.length;
    index = end;

    if (end <= limit) {
      left.push({ ...run });
      continue;
    }
    if (start >= limit) {
      right.push({ ...run });
      continue;
    }
    // A tab occupies one unit and is never split across the boundary.
    if (run.type === "tab") {
      left.push({ ...run });
      continue;
    }

    const cut = limit - start;
    const leftText = run.text.slice(0, cut);
    const rightText = run.text.slice(cut);
    if (leftText) left.push({ ...run, text: leftText });
    if (rightText) right.push({ ...run, text: rightText });
  }

  return [left, right];
}
