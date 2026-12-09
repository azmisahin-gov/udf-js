import { addParagraph, createDocument, type UdfDocument } from "@udf-js/core";

export * from "./history.js";
export * from "./base64.js";
export * from "./document.js";
export * from "./draft.js";
export * from "./handoff.js";
export * from "./image-size.js";
export * from "./page-number.js";
export * from "./table.js";
export * from "./rich-text.js";

export interface PlainTextEditorState {
  text: string;
}

/** Minimal adapter; non-paragraph blocks and rich marks are not represented. */
export function toPlainTextEditorState(document: UdfDocument): PlainTextEditorState {
  return {
    text: document.blocks.map((block) => {
      if (block.type === "paragraph") return block.runs.map((run) => run.text).join("");
      return "";
    }).join("\n")
  };
}

export function fromPlainTextEditorState(state: PlainTextEditorState, formatId = "1.8"): UdfDocument {
  const document = createDocument({ formatId });
  for (const line of state.text.split(/\r?\n/u)) addParagraph(document, line);
  return document;
}
