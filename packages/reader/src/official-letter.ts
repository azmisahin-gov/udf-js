export type OfficialLetterSectionKind =
  | "pageHeader"
  | "pageFooter"
  | "letterhead"
  | "recipient"
  | "date"
  | "number"
  | "subject"
  | "reference"
  | "body"
  | "signature"
  | "attachment"
  | "distribution"
  | "other";

export type DetectionConfidence = "high" | "medium" | "low";

export interface OfficialLetterSection {
  kind: OfficialLetterSectionKind;
  label: string;
  text: string;
  confidence: DetectionConfidence;
  lineStart: number;
  lineEnd: number;
}

export interface OfficialLetterAnalysis {
  /** True only when multiple independent official-letter signals are present. */
  isLikelyOfficialLetter: boolean;
  confidence: DetectionConfidence;
  sections: OfficialLetterSection[];
  detectedSignals: string[];
  warnings: string[];
}

const LABELS: Record<OfficialLetterSectionKind, string> = {
  pageHeader: "Sayfa üst bilgisi",
  pageFooter: "Sayfa alt bilgisi",
  letterhead: "Kurum başlığı",
  recipient: "Muhatap / makam",
  date: "Tarih",
  number: "Sayı",
  subject: "Konu",
  reference: "İlgi",
  body: "Gövde",
  signature: "İmza bölümü",
  attachment: "Ekler",
  distribution: "Dağıtım",
  other: "Diğer içerik"
};

const RECIPIENT_ENDING =
  /(?:MAKAMINA|MÜDÜRLÜĞÜNE|BAŞKANLIĞINA|VALİLİĞİNE|KAYMAKAMLIĞINA|BAŞSAVCILIĞINA|MAHKEMESİNE|REKTÖRLÜĞÜNE|KOMUTANLIĞINA)\s*$/iu;
const DATE_ONLY = /^(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})$/u;
const SIGNATURE_MARK =
  /(?:e-?imzal(?:ı|anmıştır)|elektronik\s+imza|ıslak\s+imza|imza\s+yerine\s+geçer)/iu;
const CLOSING_FORMULA =
  /(?:arz\s+ve\s+rica\s+ederim|arz\s+ederim|rica\s+ederim)[.!]?\s*$/iu;

function normalizeForMatch(value: string): string {
  return value.normalize("NFC").replace(/\s+/gu, " ").trim();
}

function classifyLine(line: string, index: number): OfficialLetterSectionKind {
  const value = normalizeForMatch(line);
  if (!value) return "other";

  if (/^Üst bilgi\s*:/iu.test(value)) return "pageHeader";
  if (/^Alt bilgi\s*:/iu.test(value)) return "pageFooter";

  if (/^(?:Sayı|Sayi|Evrak\s*(?:No|Numarası)|Belge\s*No)\s*[:：]/iu.test(value)) {
    return "number";
  }
  if (/^Konu\s*[:：]/iu.test(value)) return "subject";
  if (/^İlgi(?:si)?\s*[:：]/iu.test(value)) return "reference";
  if (/^Tarih\s*[:：]/iu.test(value) || (index < 10 && DATE_ONLY.test(value))) return "date";
  if (/^Ek(?:ler)?\s*[:：]/iu.test(value)) return "attachment";
  if (
    /^(?:DAĞITIM(?:\s+YERLERİNE)?|GEREĞİ|BİLGİ|GEREĞİ\s+VE\s+BİLGİ)\s*:?$/iu.test(value) ||
    /^Dağıtım\s*[:：]/iu.test(value)
  ) {
    return "distribution";
  }
  if (SIGNATURE_MARK.test(value) || /^(?:İmza|Elektronik\s+imza)\s*:?$/iu.test(value)) {
    return "signature";
  }
  if (RECIPIENT_ENDING.test(value) || /^Sayın\s+/iu.test(value) || /^Muhatap\b/iu.test(value)) return "recipient";

  const isLetterheadLine =
    index < 8 &&
    (/(?:^T\.?\s*C\.?$|TÜRKİYE\s+CUMHURİYETİ|ADALET\s+BAKANLIĞI|CUMHURİYET\s+BAŞSAVCILIĞI|GENEL\s+MÜDÜRLÜĞÜ|BAŞKANLIĞI|VALİLİĞİ)/iu.test(
      value
    ) ||
      /^(?:T\.?\s*C\.?)$/iu.test(value));
  if (isLetterheadLine) return "letterhead";

  return "body";
}

/**
 * Heuristically identifies common Turkish official-letter fields in an
 * already-extracted text view. It never changes source XML or claims legal
 * compliance. Unknown lines remain in the body section.
 */
export function analyzeOfficialLetter(text: string): OfficialLetterAnalysis {
  const lines = text
    .replace(/\r\n?/gu, "\n")
    .split("\n")
    .map((value, index) => ({ value: value.trim(), line: index + 1 }))
    .filter((item) => item.value.length > 0);

  const kinds = lines.map((item, index) => classifyLine(item.value, index));

  // A closing formula followed by a compact name/title block is a useful
  // signature hint even when the file omits an explicit e-signature marker.
  const closingIndex = lines.findIndex((item) => CLOSING_FORMULA.test(normalizeForMatch(item.value)));
  if (closingIndex >= 0) {
    const remaining = lines.length - closingIndex - 1;
    if (remaining > 0 && remaining <= 4) {
      for (let index = closingIndex + 1; index < lines.length; index += 1) {
        if (kinds[index] === "body") kinds[index] = "signature";
      }
    }
  }

  const signalSet = new Set<string>();
  for (const kind of kinds) {
    if (kind === "letterhead") signalSet.add("kurum başlığı");
    if (kind === "recipient") signalSet.add("muhatap");
    if (kind === "number") signalSet.add("sayı");
    if (kind === "subject") signalSet.add("konu");
    if (kind === "reference") signalSet.add("ilgi");
    if (kind === "signature") signalSet.add("imza");
    if (kind === "attachment") signalSet.add("ek");
    if (kind === "distribution") signalSet.add("dağıtım");
  }

  const hasHeaderOrRecipient = signalSet.has("kurum başlığı") || signalSet.has("muhatap");
  const hasIdentityField = signalSet.has("sayı") || signalSet.has("konu");
  const isLikelyOfficialLetter = hasHeaderOrRecipient && hasIdentityField;
  const confidence: DetectionConfidence = !isLikelyOfficialLetter
    ? "low"
    : signalSet.size >= 4
      ? "high"
      : "medium";

  const sections: OfficialLetterSection[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const kind = kinds[index];
    const previous = sections[sections.length - 1];
    if (previous?.kind === kind) {
      previous.text += "\n" + lines[index].value;
      previous.lineEnd = lines[index].line;
      continue;
    }

    sections.push({
      kind,
      label: LABELS[kind],
      text: lines[index].value,
      confidence:
        kind === "body" || kind === "other" || kind === "pageHeader" || kind === "pageFooter"
          ? "low"
          : "high",
      lineStart: lines[index].line,
      lineEnd: lines[index].line
    });
  }

  const warnings = [
    "Bu sonuç otomatik alan tespitidir; resmî yazışma mevzuatına veya UYAP Editör uyumluluğuna ilişkin uygunluk onayı değildir."
  ];
  if (!isLikelyOfficialLetter) {
    warnings.push(
      "Bir resmî üst yazıyı doğrulayacak yeterli bağımsız işaret bulunamadı. Metin, yanlış alanlara ayrılmaması için yalnızca yardımcı sınıflandırma olarak gösterilir."
    );
  }

  return {
    isLikelyOfficialLetter,
    confidence,
    sections,
    detectedSignals: [...signalSet],
    warnings
  };
}
