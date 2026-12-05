import {
  addParagraph,
  createDocument,
  type TableBorder,
  type TableCell,
  type TextAlignment,
  type TextMarks,
  type UdfDocument
} from "@udf-js/core";

const BASE: TextMarks = { fontFamily: "Times New Roman", fontSize: 12 };
const SMALL: TextMarks = { fontFamily: "Times New Roman", fontSize: 10 };
const BOLD: TextMarks = { fontFamily: "Times New Roman", fontSize: 12, bold: true };
const BOLD_SMALL: TextMarks = { fontFamily: "Times New Roman", fontSize: 10, bold: true };
const TITLE: TextMarks = { fontFamily: "Times New Roman", fontSize: 14, bold: true };
const NAME: TextMarks = { fontFamily: "Times New Roman", fontSize: 16, bold: true };
const INDENT = 35.43; // 1.25 cm first-line indent in points
const TABLE_BORDER: TableBorder = {
  width: 0.5,
  style: "solid",
  color: "#4a5568",
  edges: ["top", "right", "bottom", "left"]
};

interface ParagraphOptions {
  alignment?: TextAlignment;
  marks?: TextMarks;
  leftIndent?: number;
  rightIndent?: number;
  firstLineIndent?: number;
  lineSpacing?: number;
  spaceBefore?: number;
  spaceAfter?: number;
}

function p(document: UdfDocument, text: string, options: ParagraphOptions = {}): void {
  addParagraph(document, text, options);
}

function blank(document: UdfDocument): void {
  p(document, "");
}

function heading(document: UdfDocument, text: string): void {
  p(document, text, { marks: BOLD, spaceBefore: 8, spaceAfter: 3 });
}

function centeredTitle(document: UdfDocument, text: string): void {
  p(document, text, { alignment: "center", marks: TITLE });
}

function rightLine(document: UdfDocument, text: string, marks: TextMarks = BASE): void {
  p(document, text, { alignment: "right", marks });
}

function nextListId(document: UdfDocument): number {
  let max = 0;
  for (const block of document.blocks) {
    if (block.type === "paragraph" && block.listId !== undefined) {
      max = Math.max(max, block.listId);
    }
  }
  return max + 1;
}

function bullets(document: UdfDocument, items: string[]): void {
  if (items.length === 0) return;
  const listId = nextListId(document);
  for (const item of items) {
    const block = addParagraph(document, item, { alignment: "justify", marks: BASE, leftIndent: 25 });
    block.bulleted = true;
    block.bulletType = "BULLET_TYPE_ELLIPSE";
    block.listLevel = 1;
    block.listId = listId;
  }
}

function numbered(document: UdfDocument, items: string[]): void {
  if (items.length === 0) return;
  const listId = nextListId(document);
  for (const item of items) {
    const block = addParagraph(document, item, { alignment: "justify", marks: BASE, leftIndent: 25 });
    block.numbered = true;
    block.numberType = "NUMBER_TYPE_NUMBER_DOT";
    block.listLevel = 1;
    block.listId = listId;
  }
}

function signature(
  document: UdfDocument,
  name = "Ad SOYAD",
  role = "Görev Unvanı",
  date = "Yer, Tarih"
): void {
  blank(document);
  rightLine(document, date);
  blank(document);
  rightLine(document, name, { ...BASE, bold: true });
  rightLine(document, role, SMALL);
}

function attachments(document: UdfDocument, items: string[]): void {
  if (items.length === 0) return;
  blank(document);
  p(document, "EKLER:", { marks: BOLD });
  items.forEach((item, index) => p(document, index + 1 + ". " + item, { marks: BASE }));
}

function cell(text: string, options: { alignment?: TextAlignment; bold?: boolean } = {}): TableCell {
  return {
    verticalAlign: "middle",
    blocks: [{
      type: "paragraph",
      ...(options.alignment ? { alignment: options.alignment } : {}),
      runs: [{ type: "text", text, marks: options.bold ? BOLD_SMALL : SMALL }]
    }]
  };
}

function table(document: UdfDocument, headers: string[], rows: string[][], widths?: number[]): void {
  document.blocks.push({
    type: "table",
    name: "Tablo",
    columnWidths: widths ?? headers.map(() => Math.max(70, Math.floor(500 / headers.length))),
    border: TABLE_BORDER,
    rows: [
      { cells: headers.map((header) => cell(header, { alignment: "center", bold: true })) },
      ...rows.map((row) => ({ cells: row.map((value) => cell(value)) }))
    ]
  });
}

interface OfficialLetterOptions {
  institution: string;
  unit?: string;
  recipient: string;
  sayi?: string;
  konu: string;
  ilgi?: string;
  paragraphs: string[];
  closing?: string;
  name?: string;
  role?: string;
  date?: string;
  ekler?: string[];
  dagitim?: { geregi: string[]; bilgi?: string[] };
}

function officialLetter(options: OfficialLetterOptions): UdfDocument {
  const document = createDocument();
  p(document, "T.C.", { alignment: "center", marks: BOLD });
  p(document, options.institution, { alignment: "center", marks: BOLD });
  if (options.unit) p(document, options.unit, { alignment: "center", marks: BASE });
  blank(document);
  p(document, options.recipient, { alignment: "center", marks: BOLD });
  blank(document);
  p(document, "Sayı : " + (options.sayi ?? "E-0000/00000"), { marks: BASE });
  p(document, "Konu : " + options.konu, { marks: BOLD });
  if (options.ilgi) p(document, "İlgi : " + options.ilgi, { marks: BASE });
  blank(document);
  for (const text of options.paragraphs) {
    p(document, text, { alignment: "justify", firstLineIndent: INDENT, marks: BASE });
  }
  blank(document);
  p(document, options.closing ?? "Bilgilerinize arz ederim.", { marks: BASE });
  signature(document, options.name, options.role, options.date);
  attachments(document, options.ekler ?? []);
  if (options.dagitim) {
    blank(document);
    p(document, "DAĞITIM:", { marks: BOLD });
    p(document, "Gereği:", { marks: BASE });
    options.dagitim.geregi.forEach((item) => p(document, item, { marks: SMALL }));
    if (options.dagitim.bilgi?.length) {
      p(document, "Bilgi:", { marks: BASE });
      options.dagitim.bilgi.forEach((item) => p(document, item, { marks: SMALL }));
    }
  }
  return document;
}

interface BusinessLetterOptions {
  sender?: string[];
  date?: string;
  recipient: string[];
  subject?: string;
  salutation: string;
  paragraphs: string[];
  closing?: string;
  name: string;
  role?: string;
  attachments?: string[];
}

function businessLetter(options: BusinessLetterOptions): UdfDocument {
  const document = createDocument();
  if (options.sender?.length) {
    options.sender.forEach((line, index) => p(document, line, { marks: index === 0 ? BOLD : BASE }));
    blank(document);
  }
  rightLine(document, options.date ?? "Yer, Tarih");
  blank(document);
  options.recipient.forEach((line, index) => p(document, line, { marks: index === 0 ? BOLD : BASE }));
  blank(document);
  if (options.subject) {
    p(document, "Konu : " + options.subject, { marks: BOLD });
    blank(document);
  }
  p(document, options.salutation, { marks: BASE });
  for (const text of options.paragraphs) {
    p(document, text, { alignment: "justify", marks: BASE, spaceAfter: 4 });
  }
  blank(document);
  p(document, options.closing ?? "Saygılarımla,", { marks: BASE });
  blank(document);
  p(document, options.name, { alignment: "right", marks: { ...BASE, bold: true } });
  if (options.role) rightLine(document, options.role, SMALL);
  attachments(document, options.attachments ?? []);
  return document;
}

interface PetitionOptions {
  addressee: string;
  subject: string;
  paragraphs: string[];
  date?: string;
  name: string;
  address?: string[];
  attachments?: string[];
}

function petition(options: PetitionOptions): UdfDocument {
  const document = createDocument();
  p(document, options.addressee, { alignment: "center", marks: BOLD });
  blank(document);
  p(document, "Konu : " + options.subject, { marks: BOLD });
  blank(document);
  for (const text of options.paragraphs) {
    p(document, text, { alignment: "justify", firstLineIndent: INDENT, marks: BASE });
  }
  blank(document);
  p(document, "Gereğini bilgilerinize arz ederim.", { marks: BASE });
  blank(document);
  rightLine(document, options.date ?? "Yer, Tarih");
  rightLine(document, options.name, { ...BASE, bold: true });
  if (options.address?.length) {
    blank(document);
    options.address.forEach((line) => p(document, line, { marks: SMALL }));
  }
  attachments(document, options.attachments ?? []);
  return document;
}

interface MemoOptions {
  to: string;
  from: string;
  date: string;
  subject: string;
  paragraphs: string[];
  cc?: string[];
  attachments?: string[];
}

function memo(options: MemoOptions): UdfDocument {
  const document = createDocument();
  centeredTitle(document, "İÇ YAZIŞMA");
  blank(document);
  const line = (label: string, value: string) => p(document, label + " : " + value, { marks: BASE });
  line("Kime", options.to);
  line("Kimden", options.from);
  line("Tarih", options.date);
  line("Konu", options.subject);
  if (options.cc?.length) line("Bilgi", options.cc.join(", "));
  blank(document);
  p(document, "—", { alignment: "center", marks: SMALL });
  blank(document);
  for (const text of options.paragraphs) {
    p(document, text, { alignment: "justify", marks: BASE, spaceAfter: 4 });
  }
  attachments(document, options.attachments ?? []);
  return document;
}

interface ReportSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: { headers: string[]; rows: string[][] };
}

interface ReportOptions {
  title: string;
  subtitle?: string;
  summary?: string;
  sections: ReportSection[];
  conclusion?: string;
  preparedBy?: string;
  date?: string;
}

function report(options: ReportOptions): UdfDocument {
  const document = createDocument();
  centeredTitle(document, options.title);
  if (options.subtitle) p(document, options.subtitle, { alignment: "center", marks: SMALL });
  blank(document);
  p(document, "Hazırlayan : " + (options.preparedBy ?? "Ad SOYAD"), { marks: BASE });
  p(document, "Tarih : " + (options.date ?? "Yer, Tarih"), { marks: BASE });
  blank(document);
  if (options.summary) {
    heading(document, "Özet");
    p(document, options.summary, { alignment: "justify", marks: BASE });
    blank(document);
  }
  for (const section of options.sections) {
    heading(document, section.heading);
    for (const text of section.paragraphs ?? []) {
      p(document, text, { alignment: "justify", marks: BASE });
    }
    bullets(document, section.bullets ?? []);
    if (section.table) table(document, section.table.headers, section.table.rows);
    blank(document);
  }
  if (options.conclusion) {
    heading(document, "Sonuç");
    p(document, options.conclusion, { alignment: "justify", marks: BASE });
  }
  return document;
}

interface AgendaOptions {
  title?: string;
  date: string;
  time: string;
  place: string;
  participants: string[];
  items: Array<{ title: string; owner?: string; duration?: string }>;
}

function meetingAgenda(options: AgendaOptions): UdfDocument {
  const document = createDocument();
  centeredTitle(document, options.title ?? "TOPLANTI GÜNDEMİ");
  blank(document);
  p(document, "Tarih : " + options.date, { marks: BASE });
  p(document, "Saat : " + options.time, { marks: BASE });
  p(document, "Yer : " + options.place, { marks: BASE });
  p(document, "Katılımcılar : " + options.participants.join(", "), { marks: BASE });
  blank(document);
  heading(document, "Gündem");
  options.items.forEach((item, index) => {
    p(document, index + 1 + ". " + item.title, { marks: BASE });
    const meta = [
      item.owner ? "Sorumlu: " + item.owner : "",
      item.duration ? "Süre: " + item.duration : ""
    ].filter(Boolean).join(" · ");
    if (meta) p(document, "    " + meta, { marks: SMALL });
  });
  blank(document);
  p(document, "Toplantı sonunda alınan kararlar ayrı bir tutanakla kayıt altına alınır.", {
    alignment: "justify",
    marks: SMALL
  });
  return document;
}

interface MinutesOptions {
  date: string;
  time: string;
  place: string;
  participants: string[];
  agenda: string[];
  decisions: string[];
  actions?: Array<{ task: string; owner: string; due: string }>;
}

function meetingMinutes(options: MinutesOptions): UdfDocument {
  const document = createDocument();
  centeredTitle(document, "TOPLANTI TUTANAĞI");
  blank(document);
  p(document, "Tarih : " + options.date, { marks: BASE });
  p(document, "Saat : " + options.time, { marks: BASE });
  p(document, "Yer : " + options.place, { marks: BASE });
  p(document, "Katılımcılar : " + options.participants.join(", "), { marks: BASE });
  blank(document);
  heading(document, "Gündem");
  numbered(document, options.agenda);
  blank(document);
  heading(document, "Kararlar");
  numbered(document, options.decisions);
  if (options.actions?.length) {
    blank(document);
    heading(document, "Eylem Maddeleri");
    table(
      document,
      ["Görev", "Sorumlu", "Termin"],
      options.actions.map((action) => [action.task, action.owner, action.due]),
      [260, 120, 100]
    );
  }
  blank(document);
  p(document, "Toplantı tutanağı katılımcılar tarafından okunmuş ve onaylanmıştır.", {
    alignment: "justify",
    marks: SMALL
  });
  blank(document);
  rightLine(document, "Toplantı Başkanı", { ...BASE, bold: true });
  rightLine(document, "Ad SOYAD", SMALL);
  blank(document);
  rightLine(document, "Katip", { ...BASE, bold: true });
  rightLine(document, "Ad SOYAD", SMALL);
  return document;
}

interface CvExperience {
  role: string;
  company: string;
  period: string;
  bullets: string[];
}

interface CvEducation {
  degree: string;
  school: string;
  period: string;
}

interface CvOptions {
  name: string;
  title: string;
  contact: string[];
  summary: string;
  experience: CvExperience[];
  education: CvEducation[];
  skills: string[];
  languages: string[];
}

function cv(options: CvOptions): UdfDocument {
  const document = createDocument();
  p(document, options.name, { alignment: "center", marks: NAME });
  p(document, options.title, { alignment: "center", marks: SMALL });
  p(document, options.contact.join(" · "), { alignment: "center", marks: SMALL });
  blank(document);
  heading(document, "Özet");
  p(document, options.summary, { alignment: "justify", marks: BASE });
  blank(document);
  heading(document, "İş Deneyimi");
  for (const experience of options.experience) {
    p(document, experience.role + " — " + experience.company, { marks: { ...BASE, bold: true } });
    p(document, experience.period, { marks: SMALL });
    bullets(document, experience.bullets);
    blank(document);
  }
  heading(document, "Eğitim");
  for (const education of options.education) {
    p(document, education.degree, { marks: { ...BASE, bold: true } });
    p(document, education.school + " · " + education.period, { marks: SMALL });
  }
  blank(document);
  heading(document, "Beceriler");
  p(document, options.skills.join(" · "), { marks: BASE });
  blank(document);
  heading(document, "Diller");
  p(document, options.languages.join(" · "), { marks: BASE });
  return document;
}

export const TEMPLATE_CATEGORIES = [
  { id: "resmi", label: "Resmî Yazışma" },
  { id: "dilekce", label: "Dilekçe ve Başvuru" },
  { id: "is", label: "İş ve Ticari" },
  { id: "ic", label: "İç Yazışma ve Rapor" },
  { id: "kisisel", label: "Kişisel ve Kariyer" },
  { id: "english", label: "English Templates" }
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]["id"];

export interface DocumentTemplate {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  tags?: string[];
  build: () => UdfDocument;
}

export const TEMPLATES: DocumentTemplate[] = [
  {
    id: "resmi-ust-yazi",
    name: "Resmî Üst Yazı",
    description: "T.C., kurum, muhatap, sayı/konu/ilgi, gövde, imza, ekler ve dağıtım içeren resmî yazı iskeleti.",
    category: "resmi",
    tags: ["resmi", "üst yazı", "kurum"],
    build: () => officialLetter({
      institution: "ÖRNEK KURUM BAŞKANLIĞI",
      unit: "İnsan Kaynakları Daire Başkanlığı",
      recipient: "ÖRNEK İL MÜDÜRLÜĞÜNE",
      sayi: "E-12345678-010.01-0001",
      konu: "Personel Görevlendirmesi Hakkında",
      ilgi: "… tarihli ve … sayılı yazınız.",
      paragraphs: [
        "İlgi yazınızda belirtilen hususlar değerlendirilmiştir.",
        "Bu kapsamda, aşağıda bilgileri yer alan personelin … tarihleri arasında görevlendirilmesi uygun görülmüştür.",
        "Bilgilerinize sunulur."
      ],
      closing: "Gereğini rica ederim.",
      name: "Ad SOYAD",
      role: "Daire Başkanı",
      ekler: ["Görevlendirme listesi"],
      dagitim: { geregi: ["Örnek İl Müdürlüğü"], bilgi: ["İnsan Kaynakları Daire Başkanlığı"] }
    })
  },
  {
    id: "gorevlendirme",
    name: "Görevlendirme Yazısı",
    description: "Personelin belirli bir görev ve tarih aralığı için görevlendirilmesini bildiren yazı.",
    category: "resmi",
    tags: ["görevlendirme", "personel"],
    build: () => officialLetter({
      institution: "ÖRNEK KURUM BAŞKANLIĞI",
      recipient: "Sayın Ad SOYAD",
      konu: "Görevlendirme",
      paragraphs: [
        "Kurumumuzca yürütülen … projesi kapsamında, … tarihleri arasında … görevini yürütmek üzere görevlendirilmiş bulunmaktasınız.",
        "Görev süresince ilgili birimle koordinasyon içinde çalışmanız ve iş güvenliği kurallarına uymanız gerekmektedir.",
        "Görevlendirme süresi sonunda yapılan çalışmalara ilişkin kısa bir rapor sunulması rica olunur."
      ],
      closing: "Bilgilerinize rica ederim.",
      name: "Ad SOYAD",
      role: "Birim Yöneticisi"
    })
  },
  {
    id: "bilgilendirme",
    name: "Bilgilendirme Yazısı",
    description: "Bir konuda muhatabı kısa ve resmî biçimde bilgilendiren yazı.",
    category: "resmi",
    tags: ["bilgilendirme", "duyuru"],
    build: () => officialLetter({
      institution: "ÖRNEK KURUM BAŞKANLIĞI",
      recipient: "ÖRNEK BİRİM MÜDÜRLÜĞÜNE",
      konu: "Bilgilendirme",
      paragraphs: [
        "… tarihinde gerçekleştirilen çalışmalar kapsamında aşağıdaki hususlar tespit edilmiştir.",
        "Söz konusu hususların ilgili birimlerce değerlendirilmesi ve gerekli tedbirlerin alınması önem arz etmektedir.",
        "Konuya ilişkin gelişmelerin tarafımıza bildirilmesi rica olunur."
      ],
      name: "Ad SOYAD",
      role: "Birim Yöneticisi"
    })
  },
  {
    id: "talep",
    name: "Talep Yazısı",
    description: "Bir ihtiyaç veya hizmetin karşılanması için resmî talep yazısı.",
    category: "resmi",
    tags: ["talep", "başvuru"],
    build: () => officialLetter({
      institution: "ÖRNEK KURUM BAŞKANLIĞI",
      recipient: "ÖRNEK GENEL MÜDÜRLÜĞÜNE",
      konu: "Malzeme Talebi",
      paragraphs: [
        "Birimimizin … tarihleri arasında yürüteceği çalışmalar için aşağıda belirtilen malzemelere ihtiyaç duyulmaktadır.",
        "Söz konusu malzemelerin … tarihine kadar tarafımıza teslim edilmesi hususunda gereğini arz ederim.",
        "Talebe ilişkin ayrıntılı liste ekte sunulmuştur."
      ],
      closing: "Gereğini arz ederim.",
      name: "Ad SOYAD",
      role: "Birim Yöneticisi",
      ekler: ["Malzeme listesi"]
    })
  },
  {
    id: "cevap",
    name: "Cevap Yazısı",
    description: "Gelen bir yazıya resmî biçimde cevap veren yazı.",
    category: "resmi",
    tags: ["cevap", "ilgi"],
    build: () => officialLetter({
      institution: "ÖRNEK KURUM BAŞKANLIĞI",
      recipient: "ÖRNEK İL MÜDÜRLÜĞÜNE",
      konu: "İlgi Yazıya Cevap",
      ilgi: "… tarihli ve … sayılı yazınız.",
      paragraphs: [
        "İlgi yazınızda talep edilen hususlar incelenmiş ve aşağıdaki değerlendirmeler yapılmıştır.",
        "Buna göre, talep edilen bilgi ve belgeler ekte sunulmuş olup süreç hakkında ayrıca bilgilendirme yapılacaktır.",
        "Bilgilerinize sunulur."
      ],
      name: "Ad SOYAD",
      role: "Daire Başkanı",
      ekler: ["Bilgi ve belgeler"]
    })
  },
  {
    id: "duyuru",
    name: "Duyuru",
    description: "Kurum içi veya kamuya yönelik kısa duyuru metni.",
    category: "resmi",
    tags: ["duyuru", "ilan"],
    build: () => {
      const document = createDocument();
      centeredTitle(document, "DUYURU");
      p(document, "Sayı : E-0000/00000", { alignment: "center", marks: SMALL });
      blank(document);
      p(document, "Sayın İlgililer,", { marks: BASE });
      p(document,
        "… tarihinde … saatleri arasında … adresinde gerçekleştirilecek olan etkinlik kapsamında, aşağıdaki düzenlemeler yapılmıştır.",
        { alignment: "justify", marks: BASE, firstLineIndent: INDENT }
      );
      bullets(document, [
        "Katılım öncesinde … birimine kayıt yapılması gerekmektedir.",
        "Etkinlik süresince … kurallarına uyulması zorunludur.",
        "Sorularınız için … ile iletişime geçebilirsiniz."
      ]);
      blank(document);
      p(document, "Bilgilerinize duyurulur.", { marks: BASE });
      signature(document, "Ad SOYAD", "Birim Yöneticisi");
      return document;
    }
  },
  {
    id: "genelge",
    name: "Genelge",
    description: "Kurum genelinde uygulanacak bir kural veya düzenlemeyi bildiren genelge.",
    category: "resmi",
    tags: ["genelge", "düzenleme"],
    build: () => {
      const document = createDocument();
      centeredTitle(document, "GENELGE");
      p(document, "Sayı : B.00.0.000-000/0000", { alignment: "center", marks: SMALL });
      p(document, "Konu : … Hakkında", { alignment: "center", marks: BASE });
      blank(document);
      p(document,
        "Kurumumuz birimlerinde yürütülen çalışmaların daha etkin ve verimli hale getirilmesi amacıyla aşağıdaki hususların uygulanması uygun görülmüştür.",
        { alignment: "justify", marks: BASE, firstLineIndent: INDENT }
      );
      numbered(document, [
        "Tüm birimler, … tarihinden itibaren … esaslarına uygun hareket edecektir.",
        "Birim yöneticileri, uygulamaya ilişkin koordinasyonu sağlamakla görevlidir.",
        "Bu genelgede belirtilmeyen hususlarda ilgili mevzuat hükümleri uygulanır."
      ]);
      blank(document);
      p(document, "Bilgilerinize ve gereğini rica ederim.", { marks: BASE });
      signature(document, "Ad SOYAD", "Kurum Başkanı");
      return document;
    }
  },
  {
    id: "tutanak",
    name: "Tutanak",
    description: "Bir toplantı, tespit veya teslim sürecini kayıt altına alan tutanak.",
    category: "resmi",
    tags: ["tutanak", "tespit"],
    build: () => {
      const document = createDocument();
      centeredTitle(document, "TUTANAK");
      blank(document);
      p(document, "Tarih : … / … / …", { marks: BASE });
      p(document, "Saat : …", { marks: BASE });
      p(document, "Yer : …", { marks: BASE });
      p(document, "Konu : …", { marks: BASE });
      blank(document);
      p(document,
        "Yukarıda belirtilen tarih, saat ve yerde toplanılmış olup aşağıdaki hususlar tespit edilmiştir.",
        { alignment: "justify", marks: BASE, firstLineIndent: INDENT }
      );
      numbered(document, [
        "…",
        "…",
        "…"
      ]);
      blank(document);
      p(document,
        "İşbu tutanak, taraflarca okunarak aşağıda imza altına alınmıştır.",
        { alignment: "justify", marks: BASE }
      );
      blank(document);
      table(document, ["Ad Soyad", "Unvan", "İmza"], [["Ad SOYAD", "…", ""], ["Ad SOYAD", "…", ""]], [200, 160, 120]);
      return document;
    }
  },
  {
    id: "karar",
    name: "Karar Yazısı",
    description: "Kurul veya komisyon kararını resmî biçimde kaydeden yazı.",
    category: "resmi",
    tags: ["karar", "kurul"],
    build: () => {
      const document = createDocument();
      centeredTitle(document, "KARAR");
      p(document, "Karar No : …", { alignment: "center", marks: SMALL });
      p(document, "Karar Tarihi : … / … / …", { alignment: "center", marks: SMALL });
      blank(document);
      p(document,
        "Kurulumuz … tarihinde yaptığı toplantıda aşağıdaki kararı almıştır.",
        { alignment: "justify", marks: BASE, firstLineIndent: INDENT }
      );
      numbered(document, [
        "… konusunun … şekilde değerlendirilmesine,",
        "… için gerekli çalışmaların … birimi tarafından yürütülmesine,",
        "Kararın ilgililere bildirilmesine"
      ]);
      blank(document);
      p(document, "Oy birliğiyle karar verilmiştir.", { marks: BASE });
      blank(document);
      table(document, ["Ad Soyad", "Unvan", "İmza"], [["Ad SOYAD", "Başkan", ""], ["Ad SOYAD", "Üye", ""], ["Ad SOYAD", "Üye", ""]], [200, 160, 120]);
      return document;
    }
  },
  {
    id: "izin-talebi",
    name: "İzin Talep Yazısı",
    description: "Yıllık izin veya mazeret izni talebi için resmî yazı.",
    category: "resmi",
    tags: ["izin", "personel"],
    build: () => officialLetter({
      institution: "ÖRNEK KURUM BAŞKANLIĞI",
      recipient: "İnsan Kaynakları Daire Başkanlığına",
      konu: "Yıllık İzin Talebi",
      paragraphs: [
        "… tarihinde başlamak üzere … iş günü yıllık iznimi kullanmak istiyorum.",
        "İzin süresince birimimdeki işlerin aksamaması için gerekli devir ve koordinasyon … tarafından yürütülecektir.",
        "Gereğini arz ederim."
      ],
      closing: "Gereğini arz ederim.",
      name: "Ad SOYAD",
      role: "Görev Unvanı"
    })
  },
  {
    id: "dilekce",
    name: "Genel Dilekçe",
    description: "Bir kuruma yapılacak genel başvuru ve talep dilekçesi.",
    category: "dilekce",
    tags: ["dilekçe", "başvuru"],
    build: () => petition({
      addressee: "ÖRNEK KURUM BAŞKANLIĞINA",
      subject: "… Hakkında",
      paragraphs: [
        "… konusunda yaşanan … nedeniyle bu başvuruyu yapma zorunluluğu doğmuştur.",
        "Söz konusu konunun incelenerek gerekli işlemlerin başlatılmasını talep ediyorum.",
        "Bilgilerinize ve gereğini arz ederim."
      ],
      name: "Ad SOYAD",
      address: ["Adres : …", "Telefon : …", "E-posta : …"]
    })
  },
  {
    id: "is-basvuru",
    name: "İş Başvuru Dilekçesi",
    description: "Bir pozisyona başvuru için ön yazı ve dilekçe.",
    category: "dilekce",
    tags: ["iş başvurusu", "ön yazı"],
    build: () => petition({
      addressee: "ÖRNEK A.Ş. İNSAN KAYNAKLARI MÜDÜRLÜĞÜNE",
      subject: "… Pozisyonu Başvurusu",
      paragraphs: [
        "İlanınızda belirtilen … pozisyonu için başvuruda bulunmak istiyorum.",
        "… alanında … yıllık deneyimim bulunmakta olup … becerilerine sahibim. Özgeçmişim ekte sunulmuştur.",
        "Başvurumun değerlendirilmesini ve uygun görülmesi halinde görüşme fırsatı verilmesini rica ederim."
      ],
      name: "Ad SOYAD",
      address: ["Adres : …", "Telefon : …", "E-posta : …"],
      attachments: ["Özgeçmiş"]
    })
  },
  {
    id: "sikayet",
    name: "Şikâyet Dilekçesi",
    description: "Bir hizmet veya uygulamaya ilişkin şikâyet başvurusu.",
    category: "dilekce",
    tags: ["şikâyet", "başvuru"],
    build: () => petition({
      addressee: "ÖRNEK KURUM BAŞKANLIĞINA",
      subject: "Şikâyet",
      paragraphs: [
        "… tarihinde … konusunda yaşadığım … mağduriyeti aşağıda açıklanmıştır.",
        "…",
        "Mağduriyetin giderilmesi ve gerekli incelemenin yapılması için gereğini arz ederim."
      ],
      name: "Ad SOYAD",
      address: ["Adres : …", "Telefon : …", "E-posta : …"],
      attachments: ["Destekleyici belgeler"]
    })
  },
  {
    id: "itiraz",
    name: "İtiraz Dilekçesi",
    description: "Bir karar veya işleme karşı gerekçeli itiraz dilekçesi.",
    category: "dilekce",
    tags: ["itiraz", "karar"],
    build: () => petition({
      addressee: "ÖRNEK KURUM BAŞKANLIĞINA",
      subject: "… Kararına İtiraz",
      paragraphs: [
        "… tarihli ve … sayılı karar tarafıma … tarihinde tebliğ edilmiştir.",
        "Söz konusu kararın … gerekçesiyle hukuka aykırı olduğunu değerlendiriyorum. İtiraz gerekçelerim aşağıda sunulmuştur.",
        "Kararın yeniden incelenerek lehime düzeltilmesini talep ederim."
      ],
      name: "Ad SOYAD",
      address: ["Adres : …", "Telefon : …"],
      attachments: ["İtiraz gerekçeleri", "Ek belgeler"]
    })
  },
  {
    id: "bilgi-edinme",
    name: "Bilgi Edinme Başvurusu",
    description: "Bilgi edinme hakkı kapsamında yapılan başvuru.",
    category: "dilekce",
    tags: ["bilgi edinme", "başvuru"],
    build: () => petition({
      addressee: "ÖRNEK KURUM BAŞKANLIĞINA",
      subject: "Bilgi Edinme Başvurusu",
      paragraphs: [
        "Bilgi Edinme Hakkı Kanunu kapsamında aşağıdaki bilgileri talep ediyorum.",
        "1. …",
        "2. …",
        "Talebinin en kısa sürede cevaplandırılmasını rica ederim."
      ],
      name: "Ad SOYAD",
      address: ["Adres : …", "Telefon : …", "E-posta : …"]
    })
  },
  {
    id: "is-mektubu",
    name: "İş Mektubu",
    description: "Kurumlar arası standart iş mektubu.",
    category: "is",
    tags: ["iş mektubu", "ticari"],
    build: () => businessLetter({
      sender: ["ÖRNEK A.Ş.", "Ticaret Sicil No : …", "Adres : …"],
      recipient: ["ÖRNEK TİCARET LTD. ŞTİ.", "Sayın Yetkili"],
      subject: "İş Birliği Hakkında",
      salutation: "Sayın Yetkili,",
      paragraphs: [
        "Şirketimiz ile şirketiniz arasında … konusunda iş birliği yapılmasına ilişkin görüşmelerimiz devam etmektedir.",
        "Bu kapsamda, karşılıklı olarak … hususlarının değerlendirilmesi ve bir sonraki adımların belirlenmesi hususunu bilgilerinize sunarız.",
        "Konuya ilişkin görüşlerinizi … tarihine kadar tarafımıza iletmenizi rica ederiz."
      ],
      closing: "Saygılarımızla,",
      name: "Ad SOYAD",
      role: "Genel Müdür"
    })
  },
  {
    id: "teklif",
    name: "Teklif Mektubu",
    description: "Ürün veya hizmet teklifi ve fiyat tablosu içeren mektup.",
    category: "is",
    tags: ["teklif", "fiyat"],
    build: () => {
      const document = businessLetter({
        sender: ["ÖRNEK A.Ş.", "Adres : …", "Telefon : …"],
        recipient: ["ÖRNEK KURUM", "Satın Alma Birimi"],
        subject: "Fiyat Teklifi",
        salutation: "Sayın Yetkili,",
        paragraphs: [
          "Talebiniz üzerine hazırlanan fiyat teklifimiz aşağıda sunulmuştur.",
          "Teklifimiz … tarihine kadar geçerlidir. Ödeme ve teslim koşulları tabloda belirtilmiştir.",
          "Teklifimizi değerlendirmenizi ve olumlu yanıtınızı beklediğimizi bildiririz."
        ],
        closing: "Saygılarımızla,",
        name: "Ad SOYAD",
        role: "Satış Müdürü"
      });
      blank(document);
      table(
        document,
        ["Ürün/Hizmet", "Birim Fiyat", "Adet", "Toplam"],
        [
          ["Örnek ürün A", "1.000,00 TL", "2", "2.000,00 TL"],
          ["Örnek hizmet B", "2.500,00 TL", "1", "2.500,00 TL"],
          ["Toplam", "", "", "4.500,00 TL"]
        ],
        [200, 110, 60, 110]
      );
      return document;
    }
  },
  {
    id: "siparis",
    name: "Sipariş Yazısı",
    description: "Ürün veya hizmet siparişi ve teslim bilgileri.",
    category: "is",
    tags: ["sipariş", "teslim"],
    build: () => {
      const document = businessLetter({
        sender: ["ÖRNEK A.Ş.", "Adres : …"],
        recipient: ["ÖRNEK TEDARİKÇİ", "Sayın Yetkili"],
        subject: "Sipariş",
        salutation: "Sayın Yetkili,",
        paragraphs: [
          "Aşağıda belirtilen ürünlerin siparişi verilmiştir.",
          "Teslimatın … tarihine kadar … adresine yapılması ve sevk irsaliyesinin e-posta ile bildirilmesi rica olunur."
        ],
        closing: "Saygılarımızla,",
        name: "Ad SOYAD",
        role: "Satın Alma Sorumlusu"
      });
      blank(document);
      table(
        document,
        ["Ürün", "Miktar", "Birim", "Teslim Tarihi"],
        [
          ["Örnek ürün A", "10", "Adet", "… / … / …"],
          ["Örnek ürün B", "5", "Kutu", "… / … / …"]
        ],
        [200, 80, 80, 120]
      );
      return document;
    }
  },
  {
    id: "tesekkur",
    name: "Teşekkür Yazısı",
    description: "Bir destek veya iş birliği için teşekkür mektubu.",
    category: "is",
    tags: ["teşekkür", "iş birliği"],
    build: () => businessLetter({
      sender: ["ÖRNEK A.Ş."],
      recipient: ["ÖRNEK KURUM", "Sayın Yetkili"],
      subject: "Teşekkür",
      salutation: "Sayın Yetkili,",
      paragraphs: [
        "… tarihinde gerçekleştirdiğimiz çalışma sürecinde gösterdiğiniz yakın ilgi ve destek için teşekkür ederiz.",
        "İş birliğimizin bundan sonraki dönemde de devam etmesini temenni ederiz."
      ],
      closing: "Saygılarımızla,",
      name: "Ad SOYAD",
      role: "Genel Müdür"
    })
  },
  {
    id: "davet",
    name: "Davet Yazısı",
    description: "Etkinlik, toplantı veya organizasyon davetiyesi.",
    category: "is",
    tags: ["davet", "etkinlik"],
    build: () => businessLetter({
      sender: ["ÖRNEK A.Ş."],
      recipient: ["ÖRNEK KURUM", "Sayın Yetkili"],
      subject: "Etkinlik Daveti",
      salutation: "Sayın Yetkili,",
      paragraphs: [
        "… tarihinde … saatleri arasında … adresinde gerçekleştireceğimiz … etkinliğine sizi davet etmekten onur duyarız.",
        "Katılımınızı … tarihine kadar … adresinden teyit etmenizi rica ederiz."
      ],
      closing: "Saygılarımızla,",
      name: "Ad SOYAD",
      role: "Etkinlik Koordinatörü"
    })
  },
  {
    id: "ozur",
    name: "Özür ve Telafi Yazısı",
    description: "Yaşanan aksaklık için özür ve telafi önerisi.",
    category: "is",
    tags: ["özür", "telafi"],
    build: () => businessLetter({
      sender: ["ÖRNEK A.Ş."],
      recipient: ["ÖRNEK MÜŞTERİ", "Sayın Yetkili"],
      subject: "Özür ve Telafi",
      salutation: "Sayın Yetkili,",
      paragraphs: [
        "… tarihinde yaşanan … aksaklığı nedeniyle özür dileriz.",
        "Söz konusu durumun tekrarlanmaması için gerekli önlemler alınmış olup … telafi çalışması planlanmıştır.",
        "Anlayışınız için teşekkür ederiz."
      ],
      closing: "Saygılarımızla,",
      name: "Ad SOYAD",
      role: "Müşteri İlişkileri Müdürü"
    })
  },
  {
    id: "memorandum",
    name: "Memorandum",
    description: "Kurum içi kısa bilgilendirme ve talimat notu.",
    category: "ic",
    tags: ["memo", "iç yazışma"],
    build: () => memo({
      to: "Tüm Birim Yöneticileri",
      from: "Genel Sekreterlik",
      date: "… / … / …",
      subject: "Haftalık Raporlama Süreci",
      paragraphs: [
        "Haftalık raporların her Cuma günü saat 17.00'ye kadar … sistemi üzerinden iletilmesi gerekmektedir.",
        "Raporlarda tamamlanan işler, devam eden çalışmalar ve riskler ayrı başlıklar altında belirtilmelidir.",
        "Sürece ilişkin sorularınızı … adresine iletebilirsiniz."
      ],
      cc: ["İnsan Kaynakları"],
      attachments: ["Rapor şablonu"]
    })
  },
  {
    id: "toplanti-gundemi",
    name: "Toplantı Gündemi",
    description: "Saat, yer, katılımcı ve gündem maddeleri içeren toplantı çağrısı.",
    category: "ic",
    tags: ["toplantı", "gündem"],
    build: () => meetingAgenda({
      date: "… / … / …",
      time: "10.00 – 11.30",
      place: "Toplantı Salonu A",
      participants: ["Ad SOYAD (Başkan)", "Ad SOYAD", "Ad SOYAD"],
      items: [
        { title: "Açılış ve gündemin onayı", owner: "Toplantı Başkanı", duration: "5 dk" },
        { title: "Önceki toplantı kararlarının gözden geçirilmesi", owner: "Sekretarya", duration: "10 dk" },
        { title: "Proje ilerleme durumu", owner: "Proje Yöneticisi", duration: "30 dk" },
        { title: "Riskler ve öneriler", owner: "Tüm katılımcılar", duration: "25 dk" },
        { title: "Kapanış", owner: "Toplantı Başkanı", duration: "5 dk" }
      ]
    })
  },
  {
    id: "toplanti-notu",
    name: "Toplantı Notu / Tutanağı",
    description: "Gündem, kararlar ve eylem maddelerini içeren toplantı tutanağı.",
    category: "ic",
    tags: ["toplantı", "tutanak", "karar"],
    build: () => meetingMinutes({
      date: "… / … / …",
      time: "10.00 – 11.30",
      place: "Toplantı Salonu A",
      participants: ["Ad SOYAD", "Ad SOYAD", "Ad SOYAD"],
      agenda: ["Açılış", "Proje ilerleme durumu", "Riskler", "Kapanış"],
      decisions: [
        "Proje takviminin … tarihine göre güncellenmesine karar verildi.",
        "Eksik kaynakların … birimi tarafından tamamlanmasına karar verildi.",
        "Bir sonraki toplantının … tarihinde yapılmasına karar verildi."
      ],
      actions: [
        { task: "Takvim güncellemesi", owner: "Ad SOYAD", due: "… / … / …" },
        { task: "Kaynak tamamlama", owner: "Ad SOYAD", due: "… / … / …" }
      ]
    })
  },
  {
    id: "rapor",
    name: "Rapor",
    description: "Özet, bölümler, tablo ve sonuç içeren resmî rapor.",
    category: "ic",
    tags: ["rapor", "analiz"],
    build: () => report({
      title: "FAALİYET RAPORU",
      subtitle: "… Dönemi",
      summary: "Bu raporda … döneminde yürütülen çalışmalar, elde edilen sonuçlar ve öneriler özetlenmiştir.",
      sections: [
        {
          heading: "1. Genel Durum",
          paragraphs: [
            "Dönem içinde … alanında önemli gelişmeler kaydedilmiştir.",
            "Yürütülen çalışmalar … hedefleri doğrultusunda sürdürülmüştür."
          ]
        },
        {
          heading: "2. Sayısal Göstergeler",
          paragraphs: ["Dönem faaliyetlerine ilişkin sayısal veriler aşağıda sunulmuştur."],
          table: {
            headers: ["Gösterge", "Hedef", "Gerçekleşen", "Oran"],
            rows: [
              ["Tamamlanan iş", "100", "92", "%92"],
              ["Katılımcı sayısı", "250", "238", "%95"],
              ["Memnuniyet", "%90", "%94", "%104"]
            ]
          }
        },
        {
          heading: "3. Değerlendirme",
          bullets: [
            "Hedeflerin büyük bölümüne ulaşılmıştır.",
            "Kaynak planlamasında iyileştirme ihtiyacı bulunmaktadır.",
            "Süreç otomasyonu önümüzdeki dönemde önceliklendirilecektir."
          ]
        }
      ],
      conclusion: "Sonuç olarak dönem hedefleri büyük ölçüde gerçekleşmiş olup önerilen iyileştirmeler sonraki dönem planına dahil edilecektir.",
      preparedBy: "Ad SOYAD",
      date: "… / … / …"
    })
  },
  {
    id: "bilirkisi-raporu",
    name: "Bilirkişi Raporu",
    description: "Görev, inceleme, yöntem, bulgular, değerlendirme, sonuç ve ekler bölümleriyle sayfa numaralı bilirkişi raporu.",
    category: "ic",
    tags: ["bilirkişi", "rapor", "uzman", "mahkeme"],
    build: () => {
      const document = report({
        title: "BİLİRKİŞİ RAPORU",
        subtitle: "… Mahkemesi … Esas Sayılı Dosya",
        summary: "Bu raporda … konusundaki inceleme, uygulanan yöntem, elde edilen bulgular ve nihai kanaat özetlenmiştir.",
        sections: [
          {
            heading: "1. Görev ve Yetki",
            paragraphs: [
              "… Mahkemesi'nin … tarihli ara kararı ile … konusunda bilirkişi olarak görevlendirilmiş bulunmaktayım.",
              "Görev kapsamı, ara kararda belirtilen hususlarla sınırlıdır."
            ]
          },
          {
            heading: "2. İnceleme Konusu",
            paragraphs: [
              "İnceleme konusu, … hususunun teknik açıdan değerlendirilmesidir.",
              "Bu kapsamda … tarihleri arasında … incelenmiştir."
            ]
          },
          {
            heading: "3. İncelenen Belgeler",
            bullets: [
              "… dosyası ve ekleri",
              "… teknik belgeler ve raporlar"
            ]
          },
          {
            heading: "4. Yöntem",
            paragraphs: [
              "İnceleme, … yöntemi kullanılarak ve … kriterleri esas alınarak gerçekleştirilmiştir."
            ],
            bullets: [
              "Belgelerin … açısından karşılaştırılması",
              "… ölçüm ve hesaplamaların kontrolü"
            ]
          },
          {
            heading: "5. Bulgular",
            paragraphs: ["Yapılan incelemede aşağıdaki bulgulara ulaşılmıştır."],
            bullets: [
              "…",
              "…",
              "…"
            ]
          },
          {
            heading: "6. Değerlendirme",
            paragraphs: ["Bulgular, … çerçevesinde değerlendirilmiştir."],
            table: {
              headers: ["Konu", "Tespit", "Değerlendirme"],
              rows: [
                ["…", "…", "…"],
                ["…", "…", "…"]
              ]
            }
          },
          {
            heading: "7. Sonuç ve Kanaat",
            paragraphs: [
              "Sonuç olarak … kanaatine varılmıştır.",
              "Gereğini saygılarımla arz ederim."
            ]
          },
          {
            heading: "8. Ekler",
            bullets: ["EK-1 – …", "EK-2 – …"]
          }
        ],
        preparedBy: "Bilirkişi Ad SOYAD",
        date: "… / … / …"
      });

      while (document.blocks.length > 0) {
        const last = document.blocks.at(-1)!;
        if (last.type !== "paragraph" || last.runs.some((run) => run.text.trim() !== "")) break;
        document.blocks.pop();
      }

      document.header.push({
        type: "paragraph",
        alignment: "right",
        runs: [{
          type: "text",
          text: "Bilirkişi Raporu — Gizli",
          marks: { fontFamily: "Times New Roman", fontSize: 9, italic: true }
        }]
      });
      document.footer.push({
        type: "paragraph",
        runs: [{ type: "text", text: "  " }]
      });
      document.footerAttributes = {
        "pageNumber-spec": "BSP32_40",
        "pageNumber-color": "-16777216",
        "pageNumber-fontFace": "Arial",
        "pageNumber-fontSize": "11",
        "pageNumber-foreStr": "Sayfa ",
        "pageNumber-pageStartNumStr": ""
      };
      return document;
    }
  },
  {
    id: "basin-aciklamasi",
    name: "Basın Açıklaması",
    description: "Kamuoyuna yönelik kısa basın açıklaması.",
    category: "ic",
    tags: ["basın", "açıklama"],
    build: () => {
      const document = createDocument();
      centeredTitle(document, "BASIN AÇIKLAMASI");
      p(document, "… / … / …", { alignment: "center", marks: SMALL });
      blank(document);
      p(document,
        "… konusunda kamuoyunda oluşan bilgi kirliliğinin giderilmesi amacıyla aşağıdaki açıklamanın yapılması gerekli görülmüştür.",
        { alignment: "justify", marks: BASE, firstLineIndent: INDENT }
      );
      p(document,
        "… süreci … şekilde yürütülmekte olup ilgili tüm taraflarla koordinasyon sağlanmaktadır.",
        { alignment: "justify", marks: BASE, firstLineIndent: INDENT }
      );
      bullets(document, [
        "Konuya ilişkin resmî açıklamalar yalnızca … kanalıyla yapılacaktır.",
        "Doğrulanmamış bilgilere itibar edilmemesi önemle rica olunur.",
        "Gelişmeler kamuoyuyla paylaşılmaya devam edecektir."
      ]);
      blank(document);
      p(document, "Kamuoyuna saygıyla duyurulur.", { marks: BASE });
      blank(document);
      p(document, "Basın İlişkileri : …", { marks: SMALL });
      p(document, "E-posta : …", { marks: SMALL });
      return document;
    }
  },
  {
    id: "performans",
    name: "Performans Değerlendirme",
    description: "Dönemsel performans değerlendirme formu ve tablo.",
    category: "ic",
    tags: ["performans", "değerlendirme"],
    build: () => {
      const document = createDocument();
      centeredTitle(document, "PERFORMANS DEĞERLENDİRME FORMU");
      blank(document);
      p(document, "Dönem : …", { marks: BASE });
      p(document, "Değerlendirilen : Ad SOYAD", { marks: BASE });
      p(document, "Değerlendiren : Ad SOYAD", { marks: BASE });
      blank(document);
      table(
        document,
        ["Kriter", "Puan (1-5)", "Yorum"],
        [
          ["İş kalitesi", "", ""],
          ["Zaman yönetimi", "", ""],
          ["Takım çalışması", "", ""],
          ["İletişim", "", ""],
          ["İnisiyatif", "", ""]
        ],
        [180, 80, 240]
      );
      blank(document);
      heading(document, "Güçlü Yönler");
      bullets(document, ["…", "…"]);
      heading(document, "Gelişim Alanları");
      bullets(document, ["…", "…"]);
      heading(document, "Hedefler");
      numbered(document, ["…", "…"]);
      blank(document);
      rightLine(document, "Değerlendiren", { ...BASE, bold: true });
      rightLine(document, "Ad SOYAD", SMALL);
      return document;
    }
  },
  {
    id: "cv",
    name: "Özgeçmiş (CV)",
    description: "Özet, deneyim, eğitim, beceri ve diller içeren tek sayfalık özgeçmiş.",
    category: "kisisel",
    tags: ["cv", "özgeçmiş", "kariyer"],
    build: () => cv({
      name: "AD SOYAD",
      title: "Görev Unvanı",
      contact: ["Şehir", "Telefon", "E-posta", "Bağlantı"],
      summary: "… alanında … yıllık deneyime sahip, … konularında uzmanlaşmış bir profesyonelim. Ekip çalışmasına yatkın ve sonuç odaklı çalışırım.",
      experience: [
        {
          role: "Kıdemli Uzman",
          company: "Örnek A.Ş.",
          period: "… – …",
          bullets: [
            "… sürecinin yeniden tasarlanmasıyla … oranında verimlilik artışı sağlandı.",
            "… kişilik ekibin koordinasyonu yürütüldü."
          ]
        },
        {
          role: "Uzman",
          company: "Örnek Ltd. Şti.",
          period: "… – …",
          bullets: [
            "… projelerinde analiz ve raporlama görevleri yürütüldü.",
            "… süreçlerinin iyileştirilmesine katkı sağlandı."
          ]
        }
      ],
      education: [
        { degree: "Lisans — …", school: "Örnek Üniversitesi", period: "… – …" },
        { degree: "Lise — …", school: "Örnek Lisesi", period: "… – …" }
      ],
      skills: ["…", "…", "…", "…"],
      languages: ["Türkçe (ana dil)", "İngilizce (… seviyesi)"]
    })
  },
  {
    id: "referans",
    name: "Referans Mektubu",
    description: "Bir çalışan veya öğrenci için referans mektubu.",
    category: "kisisel",
    tags: ["referans", "kariyer"],
    build: () => businessLetter({
      sender: ["ÖRNEK A.Ş."],
      recipient: ["ÖRNEK KURUM", "İnsan Kaynakları Birimi"],
      subject: "Referans Mektubu",
      salutation: "Sayın Yetkili,",
      paragraphs: [
        "… tarihinden itibaren … pozisyonunda birlikte çalıştığım Ad SOYAD'ı … konularındaki yetkinliği ve çalışma disiplini nedeniyle tavsiye ederim.",
        "Kendisi … alanında güçlü bir analitik bakış açısına sahip olup ekip çalışmalarında yapıcı bir rol üstlenmiştir.",
        "Görüşme sürecinde ek bilgi talep etmeniz halinde tarafımla iletişime geçebilirsiniz."
      ],
      closing: "Saygılarımla,",
      name: "Ad SOYAD",
      role: "Yönetici"
    })
  },
  {
    id: "istifa",
    name: "İstifa Dilekçesi",
    description: "İşten ayrılma bildirimi ve devir süreci.",
    category: "kisisel",
    tags: ["istifa", "ayrılık"],
    build: () => petition({
      addressee: "ÖRNEK A.Ş. İNSAN KAYNAKLARI MÜDÜRLÜĞÜNE",
      subject: "İstifa Bildirimi",
      paragraphs: [
        "… tarihinden itibaren … pozisyonundaki görevimden kendi isteğimle ayrılmak istediğimi bildiririm.",
        "… tarihine kadar görev devir teslim sürecinin tamamlanması için gerekli çalışmaları yürüteceğim.",
        "Görev sürem boyunca sağlanan destek için teşekkür ederim."
      ],
      name: "Ad SOYAD",
      address: ["Adres : …", "Telefon : …"]
    })
  },
  {
    id: "niyet",
    name: "Niyet Mektubu",
    description: "Bir pozisyon veya iş birliği için niyet ve motivasyon mektubu.",
    category: "kisisel",
    tags: ["niyet", "motivasyon"],
    build: () => businessLetter({
      sender: ["Ad SOYAD", "Adres : …", "Telefon : …", "E-posta : …"],
      recipient: ["ÖRNEK KURUM", "İnsan Kaynakları Birimi"],
      subject: "… Pozisyonu İçin Niyet Mektubu",
      salutation: "Sayın Yetkili,",
      paragraphs: [
        "… pozisyonuna duyduğum ilgiyi ve kurumunuza sağlayabileceğim katkıları paylaşmak istiyorum.",
        "… alanındaki deneyimim ve … becerilerimle kurumunuzun hedeflerine katkı sağlayabileceğime inanıyorum.",
        "Başvurumun değerlendirilmesini ve uygun görülmesi halinde görüşme fırsatı verilmesini rica ederim."
      ],
      closing: "Saygılarımla,",
      name: "Ad SOYAD"
    })
  },
  {
    id: "business-letter-en",
    name: "Business Letter (EN)",
    description: "Standard English business letter with sender, recipient, subject and signature.",
    category: "english",
    tags: ["english", "business", "letter"],
    build: () => businessLetter({
      sender: ["EXAMPLE COMPANY", "Address : …", "Phone : …"],
      recipient: ["EXAMPLE TRADING LTD.", "Attn: Responsible Manager"],
      subject: "Business Cooperation",
      salutation: "Dear Sir or Madam,",
      paragraphs: [
        "We are writing to confirm our interest in cooperating with your company on … .",
        "Our team has extensive experience in … and we believe that a partnership would create value for both parties.",
        "We would appreciate your feedback by … ."
      ],
      closing: "Yours faithfully,",
      name: "Name SURNAME",
      role: "General Manager"
    })
  },
  {
    id: "memo-en",
    name: "Memo (EN)",
    description: "Internal English memorandum with TO/FROM/DATE/SUBJECT header.",
    category: "english",
    tags: ["english", "memo", "internal"],
    build: () => {
      const document = createDocument();
      centeredTitle(document, "MEMORANDUM");
      blank(document);
      const line = (label: string, value: string) => p(document, label + ": " + value, { marks: BASE });
      line("TO", "All Department Managers");
      line("FROM", "General Secretariat");
      line("DATE", "… / … / …");
      line("SUBJECT", "Weekly Reporting Process");
      blank(document);
      p(document, "—", { alignment: "center", marks: SMALL });
      blank(document);
      p(document, "Please submit weekly reports through … by Friday 5:00 PM.", { alignment: "justify", marks: BASE });
      p(document, "Reports should cover completed work, ongoing tasks and risks under separate headings.", { alignment: "justify", marks: BASE });
      p(document, "Please direct any questions to … .", { alignment: "justify", marks: BASE });
      return document;
    }
  },
  {
    id: "cover-letter-en",
    name: "Cover Letter (EN)",
    description: "English cover letter for a job application.",
    category: "english",
    tags: ["english", "cover letter", "career"],
    build: () => businessLetter({
      sender: ["Name SURNAME", "Address : …", "Phone : …", "Email : …"],
      recipient: ["EXAMPLE COMPANY", "Human Resources Department"],
      subject: "Application for … Position",
      salutation: "Dear Hiring Manager,",
      paragraphs: [
        "I am writing to apply for the … position advertised by your company.",
        "With … years of experience in … , I have developed strong skills in … that would allow me to contribute to your team.",
        "I have enclosed my CV for your review and would welcome the opportunity to discuss my application.",
        "Thank you for your time and consideration."
      ],
      closing: "Sincerely,",
      name: "Name SURNAME"
    })
  }
];

export function getTemplate(id: string): DocumentTemplate | undefined {
  return TEMPLATES.find((template) => template.id === id);
}

export function buildTemplate(id: string): UdfDocument {
  const template = getTemplate(id);
  if (!template) throw new Error("Unknown template: " + id);
  return template.build();
}
