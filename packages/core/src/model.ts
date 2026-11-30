export type TextAlignment = "left" | "center" | "right" | "justify";
export type TableVerticalAlignment = "top" | "middle" | "bottom";
export type TableBorderStyle = "none" | "solid" | "dotted" | "dashed" | "double";

export interface PageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PageSettings {
  media: string;
  width: number;
  height: number;
  unit: "pt";
  orientation: "portrait" | "landscape";
  margins: PageMargins;
  /** Observed UDF pageFormat headerFOffset, interpreted as points for serialization. */
  headerOffset?: number;
  /** Observed UDF pageFormat footerFOffset, interpreted as points for serialization. */
  footerOffset?: number;
}

export interface TextMarks {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  subscript?: boolean;
  superscript?: boolean;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  background?: string;
}

export interface TextRun {
  type: "text";
  text: string;
  marks?: TextMarks;
}

export interface ParagraphBlock {
  type: "paragraph";
  runs: TextRun[];
  alignment?: TextAlignment;
  leftIndent?: number;
  rightIndent?: number;
  firstLineIndent?: number;
  lineSpacing?: number;
  spaceBefore?: number;
  spaceAfter?: number;
}

export interface PageBreakBlock { type: "pageBreak"; }

export interface TableBorder {
  width: number;
  style: TableBorderStyle;
  color?: string;
  /** Bit-mask order used by observed UDF borderSpec: top=1, right=2, bottom=4, left=8. */
  edges?: Array<"top" | "right" | "bottom" | "left">;
}

export interface TableCell {
  blocks: DocumentBlock[];
  colSpan?: number;
  rowSpan?: number;
  verticalAlign?: TableVerticalAlignment;
  backgroundColor?: string;
  border?: TableBorder;
}

export interface TableRow {
  cells: TableCell[];
  height?: number;
}

export interface TableBlock {
  type: "table";
  rows: TableRow[];
  name?: string;
  columnWidths?: number[];
  border?: TableBorder;
}

export interface ImageBlock {
  type: "image";
  assetId: string;
  alt?: string;
  width?: number;
  height?: number;
}

export type DocumentBlock = ParagraphBlock | PageBreakBlock | TableBlock | ImageBlock;

export interface StyleDefinition {
  name: string;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  subscript?: boolean;
  superscript?: boolean;
  color?: string;
  background?: string;
}

export interface DocumentAsset {
  id: string;
  mediaType: string;
  data: Uint8Array;
  fileName?: string;
}

export interface PreservedXmlExtension {
  xml: string;
  location?: string;
}

export interface UdfDocument {
  /** UDF format identifier observed in the source template, for example "1.8". */
  formatId: string;
  page: PageSettings;
  blocks: DocumentBlock[];
  /** Page-level content is modeled separately from the main body. */
  header: DocumentBlock[];
  footer: DocumentBlock[];
  styles: StyleDefinition[];
  assets: DocumentAsset[];
  extensions: PreservedXmlExtension[];
}

export interface CreateDocumentOptions {
  formatId?: string;
  page?: Partial<Omit<PageSettings, "margins">> & {
    margins?: Partial<PageMargins>;
  };
}
