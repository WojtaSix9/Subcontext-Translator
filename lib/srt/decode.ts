export type DetectedEncoding = "utf-8" | "windows-1250" | "utf-16le" | "utf-16be";

export interface DecodedText {
  text: string;
  encoding: DetectedEncoding;
  hadBom: boolean;
}

/**
 * Dekoduje bajty pliku: UTF-16 po BOM, UTF-8 (strict), a przy błędzie
 * fallback do Windows-1250. BOM jest usuwany z wyniku.
 */
export function decodeSrtBytes(bytes: Uint8Array): DecodedText {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), encoding: "utf-16le", hadBom: true };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder("utf-16be").decode(bytes.subarray(2)), encoding: "utf-16be", hadBom: true };
  }
  const hadBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const body = hadBom ? bytes.subarray(3) : bytes;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    return { text, encoding: "utf-8", hadBom };
  } catch {
    return { text: new TextDecoder("windows-1250").decode(body), encoding: "windows-1250", hadBom };
  }
}
