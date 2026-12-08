export type TextAlignment = "left" | "center" | "right" | "justify";
export type TableVerticalAlignment = "top" | "middle" | "bottom";
export type TableBorderStyle = "none" | "solid" | "dotted" | "dashed" | "double";
export type TableBorderEdge = "top" | "right" | "bottom" | "left";

/** Raw TabSet codes are retained because independent references disagree on some enum meanings. */
export interface TabStop {
  position: number;
  alignmentCode: number;
  leaderCode: number;
}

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

/** Explicit UDF <tab> character; tab-stop positioning is stored on its paragraph. */
export interface TabRun {
  type: "tab";
  text: "\t";
}

export type ParagraphRun = TextRun | TabRun;

export interface ParagraphBlock {
  type: "paragraph";
  runs: ParagraphRun[];
  alignment?: TextAlignment;
  leftIndent?: number;
  rightIndent?: number;
  firstLineIndent?: number;
  lineSpacing?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  tabStops?: TabStop[];
  /** UYAP bulleted list flag. */
  bulleted?: boolean;
  /** UYAP numbered list flag. */
  numbered?: boolean;
  /** Observed UYAP BulletType, for example BULLET_TYPE_ELLIPSE. */
  bulletType?: string;
  /** Observed UYAP NumberType, for example NUMBER_TYPE_NUMBER_DOT. */
  numberType?: string;
  /** List nesting level, 0 or 1 in observed files. */
  listLevel?: number;
  /** Groups consecutive list items; UYAP uses small integers. */
  listId?: number;
}

export interface PageBreakBlock { type: "pageBreak"; }

export interface TableBorder {
  width: number;
  style: TableBorderStyle;
  color?: string;
  /** Bit-mask order used by observed UDF borderSpec: top=1, right=2, bottom=4, left=8. */
  edges?: TableBorderEdge[];
}

/** Per-edge borders can be edited/rendered independently even when UDF only serializes a shared style+mask. */
export type TableBorderSet = Partial<Record<TableBorderEdge, Omit<TableBorder, "edges">>>;

export interface TableCell {
  blocks: DocumentBlock[];
  colSpan?: number;
  rowSpan?: number;
  verticalAlign?: TableVerticalAlignment;
  backgroundColor?: string;
  /** Shared style applied to the listed edges. */
  border?: TableBorder;
  /** Independent edge styles; Writer rejects combinations that UDF cannot encode. */
  borders?: TableBorderSet;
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

/** Raw header/footer attributes are retained verbatim; pageNumber-spec remains an opaque UYAP field. */
export type PageSectionAttributes = Readonly<Record<string, string>>;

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
  /** UYAP style description, for example "Gövde". */
  description?: string;
  /** UYAP/Swing FONT_ATTRIBUTE_KEY retained verbatim. */
  fontAttributeKey?: string;
}

export interface DocumentAsset {
  id: string;
  mediaType: string;
  data: Uint8Array;
  fileName?: string;
}

/** Page-level letterhead/background image, drawn behind the body on every page. */
export interface PageBackground {
  assetId: string;
  leftMargin?: number;
  topMargin?: number;
  rightMargin?: number;
  bottomMargin?: number;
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
  /** Page-level content and their raw attributes are modeled separately from the main body. */
  header: DocumentBlock[];
  headerAttributes: PageSectionAttributes;
  footer: DocumentBlock[];
  footerAttributes: PageSectionAttributes;
  styles: StyleDefinition[];
  assets: DocumentAsset[];
  /** Optional letterhead/background image from <properties><bgImage>. */
  background?: PageBackground;
  extensions: PreservedXmlExtension[];
}

export interface CreateDocumentOptions {
  formatId?: string;
  page?: Partial<Omit<PageSettings, "margins">> & {
    margins?: Partial<PageMargins>;
  };
}
