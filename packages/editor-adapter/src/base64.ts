const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function encodeBase64(bytes: Uint8Array): string {
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]!;
    const hasSecond = index + 1 < bytes.length;
    const hasThird = index + 2 < bytes.length;
    const second = hasSecond ? bytes[index + 1]! : 0;
    const third = hasThird ? bytes[index + 2]! : 0;
    output += BASE64_ALPHABET[first >>> 2]!;
    output += BASE64_ALPHABET[((first & 3) << 4) | (second >>> 4)]!;
    output += hasSecond ? BASE64_ALPHABET[((second & 15) << 2) | (third >>> 6)]! : "=";
    output += hasThird ? BASE64_ALPHABET[third & 63]! : "=";
  }
  return output;
}

export function decodeBase64(value: string): Uint8Array {
  const clean = value.replace(/\s+/gu, "").replace(/-/gu, "+").replace(/_/gu, "/").replace(/=+$/u, "");
  const output: number[] = [];
  let accumulator = 0;
  let bitCount = 0;

  for (const character of clean) {
    const digit = BASE64_ALPHABET.indexOf(character);
    if (digit < 0) throw new Error("Geçersiz base64 verisi.");
    accumulator = (accumulator << 6) | digit;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      output.push((accumulator >>> bitCount) & 0xff);
    }
  }
  return new Uint8Array(output);
}

export function encodeBase64Url(bytes: Uint8Array): string {
  return encodeBase64(bytes).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

export function decodeBase64Url(value: string): Uint8Array {
  return decodeBase64(value);
}

export function encodeUtf8Base64Url(value: string): string {
  return encodeBase64Url(new TextEncoder().encode(value));
}

export function decodeUtf8Base64Url(value: string): string {
  return new TextDecoder().decode(decodeBase64Url(value));
}
