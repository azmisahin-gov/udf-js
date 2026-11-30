export type TextAlignment = "left" | "center" | "right" | "justify";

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
}

export interface TextMarks {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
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
}

export interface PageBreakBlock { type: "pageBreak"; }

export interface TableCell {
  blocks: DocumentBlock[];
  colSpan?: number;
  rowSpan?: number;
}

export interface TableBlock {
  type: "table";
  rows: Array<{ cells: TableCell[] }>;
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
  color?: string;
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
