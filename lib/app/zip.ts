import JSZip from "jszip";

export interface OutputFile {
  name: string;
  content: string;
}

/** ZIP ze wszystkimi plikami wynikowymi; zawartość zawsze w UTF-8. */
export async function buildZip(files: OutputFile[]): Promise<ArrayBuffer> {
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, new TextEncoder().encode(f.content));
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
