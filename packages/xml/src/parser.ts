export type XmlNode = XmlElement | XmlText | XmlCdata | XmlComment | XmlProcessingInstruction;

export interface XmlDocument {
  source: string;
  root: XmlElement;
  children: XmlNode[];
}

export interface XmlElement {
  type: "element";
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  startOffset: number;
  endOffset: number;
  startTagEnd: number;
  endTagStart?: number;
  selfClosing: boolean;
}

export interface XmlText {
  type: "text";
  raw: string;
  value: string;
  startOffset: number;
  endOffset: number;
}

export interface XmlCdata {
  type: "cdata";
  value: string;
  startOffset: number;
  endOffset: number;
}

export interface XmlComment {
  type: "comment";
  value: string;
  startOffset: number;
  endOffset: number;
}

export interface XmlProcessingInstruction {
  type: "processing-instruction";
  target: string;
  data: string;
  startOffset: number;
  endOffset: number;
}

export interface ParseXmlOptions {
  maxBytes?: number;
  maxNodes?: number;
  maxDepth?: number;
}

const XML_NAME_START = /[A-Za-z_:]/u;
const XML_NAME_CONTINUE = /[A-Za-z0-9_.:-]/u;
const PREDEFINED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'"
};

function xmlError(message: string, offset: number): SyntaxError {
  return new SyntaxError("Invalid XML at offset " + offset + ": " + message);
}

function isValidXmlCodePoint(value: number): boolean {
  return value === 0x9 || value === 0xa || value === 0xd ||
    (value >= 0x20 && value <= 0xd7ff) ||
    (value >= 0xe000 && value <= 0xfffd) ||
    (value >= 0x10000 && value <= 0x10ffff);
}

/** Decodes only XML's five predefined entities and numeric character references. */
export function decodeXmlEntities(value: string): string {
  let result = "";
  let offset = 0;
  while (offset < value.length) {
    const ampersand = value.indexOf("&", offset);
    if (ampersand < 0) {
      result += value.slice(offset);
      break;
    }
    result += value.slice(offset, ampersand);
    const semicolon = value.indexOf(";", ampersand + 1);
    if (semicolon < 0) throw new SyntaxError("Unterminated XML entity reference.");
    const entity = value.slice(ampersand + 1, semicolon);
    let decoded: string | undefined = Object.hasOwn(PREDEFINED_ENTITIES, entity) ? PREDEFINED_ENTITIES[entity] : undefined;

    if (decoded === undefined && (entity.startsWith("#x") || entity.startsWith("#X"))) {
      const digits = entity.slice(2);
      if (!/^[0-9a-f]+$/iu.test(digits)) throw new SyntaxError("Invalid XML character reference: &" + entity + ";");
      const codePoint = Number.parseInt(digits, 16);
      if (!isValidXmlCodePoint(codePoint)) throw new SyntaxError("Invalid XML character reference: &" + entity + ";");
      decoded = String.fromCodePoint(codePoint);
    } else if (decoded === undefined && entity.startsWith("#")) {
      const digits = entity.slice(1);
      if (!/^[0-9]+$/u.test(digits)) throw new SyntaxError("Invalid XML character reference: &" + entity + ";");
      const codePoint = Number.parseInt(digits, 10);
      if (!isValidXmlCodePoint(codePoint)) throw new SyntaxError("Invalid XML character reference: &" + entity + ";");
      decoded = String.fromCodePoint(codePoint);
    }

    if (decoded === undefined) throw new SyntaxError("Unsupported XML entity reference: &" + entity + ";");
    result += decoded;
    offset = semicolon + 1;
  }
  return result;
}

function readName(source: string, offset: number): { name: string; next: number } {
  if (!XML_NAME_START.test(source[offset] ?? "")) throw xmlError("Expected an XML name.", offset);
  let next = offset + 1;
  while (next < source.length && XML_NAME_CONTINUE.test(source[next]!)) next += 1;
  return { name: source.slice(offset, next), next };
}

/**
 * Parses XML without resolving external identifiers, DTDs, or custom entities.
 * The original source and every node's source offsets are retained so callers
 * can inspect unknown UDF extensions without reserializing or normalizing them.
 */
export function parseXml(source: string, options: ParseXmlOptions = {}): XmlDocument {
  const maxBytes = options.maxBytes ?? 500 * 1024 * 1024;
  const maxNodes = options.maxNodes ?? 2_000_000;
  const maxDepth = options.maxDepth ?? 256;
  // UTF-8 is at most three bytes per UTF-16 code unit, so avoid encoding the
  // whole source just to check a small document.
  if (source.length > maxBytes ||
      (source.length > Math.floor(maxBytes / 3) &&
        new TextEncoder().encode(source).byteLength > maxBytes)) {
    throw new RangeError(
      "XML source exceeds the " + Math.round(maxBytes / (1024 * 1024)) + " MB limit."
    );
  }

  const documentChildren: XmlNode[] = [];
  const stack: XmlElement[] = [];
  let root: XmlElement | undefined;
  let position = 0;
  let nodeCount = 0;

  const addNode = (node: XmlNode): void => {
    nodeCount += 1;
    if (nodeCount > maxNodes) throw new RangeError("XML node count exceeds the " + maxNodes + " node limit.");
    const parent = stack.at(-1);
    if (parent) {
      parent.children.push(node);
    } else if (node.type === "text" && node.value.trim() === "") {
      documentChildren.push(node);
    } else if (node.type === "comment" || node.type === "processing-instruction") {
      documentChildren.push(node);
    } else if (node.type === "element") {
      if (root) throw xmlError("Only one document element is allowed.", node.startOffset);
      root = node;
      documentChildren.push(node);
    } else {
      throw xmlError("CDATA or non-whitespace text is not allowed outside the root element.", node.startOffset);
    }
  };

  while (position < source.length) {
    if (source[position] !== "<") {
      const end = source.indexOf("<", position);
      const next = end < 0 ? source.length : end;
      const raw = source.slice(position, next);
      addNode({
        type: "text",
        raw,
        value: decodeXmlEntities(raw),
        startOffset: position,
        endOffset: next
      });
      position = next;
      continue;
    }

    const start = position;

    if (source.startsWith("<!--", position)) {
      const close = source.indexOf("-->", position + 4);
      if (close < 0) throw xmlError("Unterminated comment.", start);
      const value = source.slice(position + 4, close);
      if (value.includes("--")) throw xmlError("The sequence '--' is not allowed inside a comment.", start);
      position = close + 3;
      addNode({ type: "comment", value, startOffset: start, endOffset: position });
      continue;
    }

    if (source.startsWith("<![CDATA[", position)) {
      if (stack.length === 0) throw xmlError("CDATA is only allowed inside the root element.", start);
      const close = source.indexOf("]]>", position + 9);
      if (close < 0) throw xmlError("Unterminated CDATA section.", start);
      const value = source.slice(position + 9, close);
      position = close + 3;
      addNode({ type: "cdata", value, startOffset: start, endOffset: position });
      continue;
    }

    if (source.startsWith("<?", position)) {
      const close = source.indexOf("?>", position + 2);
      if (close < 0) throw xmlError("Unterminated processing instruction.", start);
      const body = source.slice(position + 2, close);
      const firstSpace = body.search(/\s/u);
      const target = firstSpace < 0 ? body : body.slice(0, firstSpace);
      if (!target || !XML_NAME_START.test(target[0]!)) throw xmlError("Invalid processing-instruction target.", start);
      position = close + 2;
      addNode({
        type: "processing-instruction",
        target,
        data: firstSpace < 0 ? "" : body.slice(firstSpace).trim(),
        startOffset: start,
        endOffset: position
      });
      continue;
    }

    if (source.startsWith("<!DOCTYPE", position) || source.startsWith("<!ENTITY", position)) {
      throw xmlError("DOCTYPE and entity declarations are disabled.", start);
    }

    if (source.startsWith("</", position)) {
      position += 2;
      while (/\s/u.test(source[position] ?? "")) position += 1;
      const parsed = readName(source, position);
      position = parsed.next;
      while (/\s/u.test(source[position] ?? "")) position += 1;
      if (source[position] !== ">") throw xmlError("Expected '>' after closing tag name.", position);
      position += 1;
      const current = stack.pop();
      if (!current) throw xmlError("Unexpected closing tag.", start);
      if (current.name !== parsed.name) {
        throw xmlError("Closing tag </" + parsed.name + "> does not match <" + current.name + ">.", start);
      }
      current.endTagStart = start;
      current.endOffset = position;
      continue;
    }

    if (source.startsWith("<!", position)) {
      throw xmlError("Unsupported XML declaration.", start);
    }

    position += 1;
    while (/\s/u.test(source[position] ?? "")) position += 1;
    const parsedName = readName(source, position);
    const name = parsedName.name;
    position = parsedName.next;
    const attributes = Object.create(null) as Record<string, string>;
    let selfClosing = false;

    while (position < source.length) {
      while (/\s/u.test(source[position] ?? "")) position += 1;
      if (source.startsWith("/>", position)) {
        selfClosing = true;
        position += 2;
        break;
      }
      if (source[position] === ">") {
        position += 1;
        break;
      }
      const attr = readName(source, position);
      position = attr.next;
      if (Object.hasOwn(attributes, attr.name)) throw xmlError("Duplicate attribute '" + attr.name + "'.", position);
      while (/\s/u.test(source[position] ?? "")) position += 1;
      if (source[position] !== "=") throw xmlError("Expected '=' after attribute name.", position);
      position += 1;
      while (/\s/u.test(source[position] ?? "")) position += 1;
      const quote = source[position];
      if (quote !== '"' && quote !== "'") throw xmlError("Attribute values must be quoted.", position);
      position += 1;
      const valueStart = position;
      const valueEnd = source.indexOf(quote, position);
      if (valueEnd < 0) throw xmlError("Unterminated attribute value.", valueStart);
      const rawValue = source.slice(valueStart, valueEnd);
      if (rawValue.includes("<")) throw xmlError("'<' is not allowed in an attribute value.", valueStart);
      attributes[attr.name] = decodeXmlEntities(rawValue);
      position = valueEnd + 1;
    }

    if (position > source.length || source[position - 1] !== ">") {
      throw xmlError("Unterminated start tag.", start);
    }

    const element: XmlElement = {
      type: "element",
      name,
      attributes,
      children: [],
      startOffset: start,
      endOffset: selfClosing ? position : 0,
      startTagEnd: position,
      selfClosing
    };
    addNode(element);

    if (!selfClosing) {
      stack.push(element);
      if (stack.length > maxDepth) throw new RangeError("XML nesting depth exceeds the " + maxDepth + " level limit.");
    }
  }

  if (stack.length > 0) throw xmlError("Unclosed element <" + stack.at(-1)!.name + ">.", stack.at(-1)!.startOffset);
  if (!root) throw xmlError("The document has no root element.", 0);

  return { source, root, children: documentChildren };
}

/** Returns the exact input string; no pretty-printing or normalization occurs. */
export function serializeXmlDocument(document: XmlDocument): string {
  return document.source;
}

export function getXmlChildren(element: XmlElement, name?: string): XmlElement[] {
  return element.children.filter(
    (node): node is XmlElement => node.type === "element" && (name === undefined || node.name === name)
  );
}

export function getXmlChild(element: XmlElement, name: string): XmlElement | undefined {
  return getXmlChildren(element, name)[0];
}

export function getXmlText(element: XmlElement): string {
  return element.children
    .filter((node): node is XmlText | XmlCdata => node.type === "text" || node.type === "cdata")
    .map((node) => node.value)
    .join("");
}
