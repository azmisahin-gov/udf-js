import type { ParagraphRun, TextMarks } from "@udf-js/core";

const ZERO_WIDTH = /\u200B/gu;

function marksFromElement(element: HTMLElement): TextMarks {
  const marks: TextMarks = {};
  const tag = element.tagName;
  if (tag === "B" || tag === "STRONG") marks.bold = true;
  if (tag === "I" || tag === "EM") marks.italic = true;
  if (tag === "U") marks.underline = true;
  if (tag === "S" || tag === "STRIKE" || tag === "DEL") marks.strikethrough = true;
  if (tag === "SUP") marks.superscript = true;
  if (tag === "SUB") marks.subscript = true;

  const style = element.style;
  const weight = style.fontWeight;
  if (weight === "bold" || weight === "bolder" || Number.parseInt(weight, 10) >= 600) marks.bold = true;
  if (style.fontStyle === "italic" || style.fontStyle === "oblique") marks.italic = true;

  const decoration = (style.textDecorationLine || style.textDecoration || "").toLowerCase();
  if (decoration.includes("underline")) marks.underline = true;
  if (decoration.includes("line-through")) marks.strikethrough = true;

  if (style.fontFamily) marks.fontFamily = style.fontFamily.replace(/^["']|["']$/gu, "");
  if (style.fontSize) {
    const size = Number.parseFloat(style.fontSize);
    if (Number.isFinite(size) && size > 0) marks.fontSize = Math.round(size * 100) / 100;
  }
  if (style.color) marks.color = style.color;
  if (style.backgroundColor && style.backgroundColor !== "transparent") marks.background = style.backgroundColor;
  if (style.verticalAlign === "sub") marks.subscript = true;
  if (style.verticalAlign === "super") marks.superscript = true;

  return marks;
}

function mergeTextMarks(base: TextMarks, extra: TextMarks): TextMarks {
  const merged: TextMarks = { ...base };
  if (extra.bold) merged.bold = true;
  if (extra.italic) merged.italic = true;
  if (extra.underline) merged.underline = true;
  if (extra.strikethrough) merged.strikethrough = true;
  if (extra.subscript) merged.subscript = true;
  if (extra.superscript) merged.superscript = true;
  if (extra.fontFamily !== undefined) merged.fontFamily = extra.fontFamily;
  if (extra.fontSize !== undefined) merged.fontSize = extra.fontSize;
  if (extra.color !== undefined) merged.color = extra.color;
  if (extra.background !== undefined) merged.background = extra.background;
  return merged;
}

function sameTextMarks(left: TextMarks | undefined, right: TextMarks): boolean {
  const flags = ["bold", "italic", "underline", "strikethrough", "subscript", "superscript"] as const;
  for (const flag of flags) {
    if (Boolean(left?.[flag]) !== Boolean(right[flag])) return false;
  }
  return left?.fontFamily === right.fontFamily &&
    left?.fontSize === right.fontSize &&
    left?.color === right.color &&
    left?.background === right.background;
}

/**
 * Reconstructs model runs from the browser-managed DOM of a contentEditable
 * paragraph. Marks are read from inline styles and semantic tags produced by
 * execCommand or by typing inside rendered spans.
 */
export function parseRunsFromElement(root: HTMLElement): ParagraphRun[] {
  const runs: ParagraphRun[] = [];

  const push = (value: string, marks: TextMarks): void => {
    const text = value.replace(ZERO_WIDTH, "").replace(/\r?\n/gu, " ");
    if (!text) return;
    if (text === "\t") {
      runs.push({ type: "tab", text: "\t" });
      return;
    }

    const last = runs.at(-1);
    if (last?.type === "text" && sameTextMarks(last.marks, marks)) {
      last.text += text;
      return;
    }
    runs.push({
      type: "text",
      text,
      ...(Object.keys(marks).length > 0 ? { marks: { ...marks } } : {})
    });
  };

  const visit = (node: Node, inherited: TextMarks): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      push(node.textContent ?? "", inherited);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const element = node as HTMLElement;
    if (element.tagName === "BR") {
      push(" ", inherited);
      return;
    }
    if (element !== root && ["DIV", "P"].includes(element.tagName)) push(" ", inherited);

    const marks = mergeTextMarks(inherited, marksFromElement(element));
    for (const child of Array.from(element.childNodes)) visit(child, marks);
  };

  const baseMarks = marksFromElement(root);
  for (const child of Array.from(root.childNodes)) visit(child, baseMarks);
  return runs;
}
