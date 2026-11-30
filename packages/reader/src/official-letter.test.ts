import { describe, expect, it } from "vitest";
import { analyzeOfficialLetter } from "./official-letter.js";

describe("analyzeOfficialLetter", () => {
  it("detects common sections in a Turkish official upper letter", () => {
    const text = [
      "T.C.",
      "ADALET BAKANLIĞI",
      "ANTALYA CUMHURİYET BAŞSAVCILIĞI",
      "Sayı : E-123456",
      "Konu : Bilgi talebi",
      "ANTALYA VALİLİĞİNE",
      "İlgi : 25.11.2026 tarihli yazı",
      "Talebin değerlendirilmesi hususunda gereğini rica ederim.",
      "Ahmet Örnek",
      "Cumhuriyet Savcısı",
      "Ek: 1 belge",
      "DAĞITIM YERLERİNE"
    ].join("\n");

    const result = analyzeOfficialLetter(text);
    expect(result.isLikelyOfficialLetter).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.detectedSignals).toContain("kurum başlığı");
    expect(result.sections.some((section) => section.kind === "number" && section.text.includes("E-123456"))).toBe(true);
    expect(result.sections.some((section) => section.kind === "subject")).toBe(true);
    expect(result.sections.some((section) => section.kind === "recipient")).toBe(true);
    expect(result.sections.some((section) => section.kind === "reference")).toBe(true);
    expect(result.sections.some((section) => section.kind === "signature" && section.text.includes("Ahmet Örnek"))).toBe(true);
    expect(result.sections.some((section) => section.kind === "attachment")).toBe(true);
    expect(result.sections.some((section) => section.kind === "distribution")).toBe(true);
    expect(result.warnings[0]).toContain("uygunluk onayı değildir");
  });

  it("does not label an ordinary report as an official upper letter", () => {
    const result = analyzeOfficialLetter("UZMAN GÖRÜŞÜ\n\nİnceleme konusu ve sonuçlar aşağıda açıklanmıştır.\n\nSonuç");
    expect(result.isLikelyOfficialLetter).toBe(false);
    expect(result.confidence).toBe("low");
    expect(result.sections.every((section) => section.kind === "body")).toBe(true);
  });

  it("recognizes page metadata separately and preserves table separators", () => {
    const result = analyzeOfficialLetter(
      "Üst bilgi:\nT.C.\nKonu: Bilgi\nMuhatap makamına\nAdı | Soyadı\nAlt bilgi:\nSayfa 1"
    );
    expect(result.sections.some((section) => section.kind === "pageHeader")).toBe(true);
    expect(result.sections.some((section) => section.kind === "pageFooter")).toBe(true);
    expect(result.sections.some((section) => section.text === "Adı | Soyadı")).toBe(true);
  });
});
