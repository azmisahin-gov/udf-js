/** Font bytes required by the PDF writer. All eight faces are embedded in the output. */
export interface PdfFontSet {
  serifRegular: Uint8Array;
  serifBold: Uint8Array;
  serifItalic: Uint8Array;
  serifBoldItalic: Uint8Array;
  sansRegular: Uint8Array;
  sansBold: Uint8Array;
  sansItalic: Uint8Array;
  sansBoldItalic: Uint8Array;
  /** Optional last-resort face for glyphs missing from Liberation (for example ₺). */
  fallback?: Uint8Array;
}

/**
 * Liberation fonts are metric-compatible with Times New Roman / Arial, so the
 * exported PDF stays close to the editor preview. They are subset to Latin,
 * Turkish and common punctuation to keep the browser payload small.
 */
export const DEFAULT_FONT_FILES: Record<keyof PdfFontSet, string> = {
  serifRegular: "LiberationSerif-Regular.ttf",
  serifBold: "LiberationSerif-Bold.ttf",
  serifItalic: "LiberationSerif-Italic.ttf",
  serifBoldItalic: "LiberationSerif-BoldItalic.ttf",
  sansRegular: "LiberationSans-Regular.ttf",
  sansBold: "LiberationSans-Bold.ttf",
  sansItalic: "LiberationSans-Italic.ttf",
  sansBoldItalic: "LiberationSans-BoldItalic.ttf",
  fallback: "Fallback.ttf"
};

/** Fetch every font file relative to `baseUrl` (for example `new URL("fonts/", location.href)`). */
export async function fetchPdfFonts(
  baseUrl: string | URL,
  files: Partial<Record<keyof PdfFontSet, string>> = DEFAULT_FONT_FILES
): Promise<PdfFontSet> {
  const result = {} as PdfFontSet;
  await Promise.all(
    (Object.keys(files) as (keyof PdfFontSet)[]).map(async (key) => {
      const url = new URL(files[key]!, baseUrl);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Font could not be loaded: ${url.href} (${response.status})`);
      }
      result[key] = new Uint8Array(await response.arrayBuffer());
    })
  );
  return result;
}
