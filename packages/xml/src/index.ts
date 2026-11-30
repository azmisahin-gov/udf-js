export function escapeXmlText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function escapeXmlAttribute(value: string): string {
  return escapeXmlText(value).replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

/** Splits a CDATA terminator into adjacent CDATA sections. */
export function escapeCdata(value: string): string {
  return value.replaceAll("]]>", "]]]]><![CDATA[>");
}

export function isXmlLike(value: string): boolean {
  return /^\s*<\?xml\b|^\s*<[A-Za-z_]/u.test(value);
}

export * from "./parser.js";
