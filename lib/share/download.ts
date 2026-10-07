// Stored ZIP entries need no dependency or recompression: every selected image remains byte-for-byte identical.
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ value >>> 1 : value >>> 1;
  return value >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 0xff] ^ value >>> 8;
  return (value ^ 0xffffffff) >>> 0;
}

export async function createShareDownload(files: File[], archiveName: string): Promise<File> {
  if (!files.length) throw new Error('Nessuna immagine da salvare.');
  if (files.length === 1) return files[0];
  const local: Uint8Array<ArrayBuffer>[] = [], central: Uint8Array<ArrayBuffer>[] = [];
  let localSize = 0, centralSize = 0;
  const extension = files[0].name.match(/\.(jpg|png)$/u)?.[1];
  if (!extension) throw new Error('Nome immagine non valido.');
  for (const file of files) {
    if (!/^[\w.-]+\.(?:jpg|png)$/u.test(file.name) || !file.name.endsWith(`.${extension}`)) {
      throw new Error('Nome immagine non valido.');
    }
    const name = new TextEncoder().encode(file.name);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const crc = crc32(bytes);
    const header = new Uint8Array(30 + name.length), view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(12, 0x21, true); // 1980-01-01, deterministic and valid for ZIP.
    view.setUint32(14, crc, true);
    view.setUint32(18, bytes.length, true);
    view.setUint32(22, bytes.length, true);
    view.setUint16(26, name.length, true);
    header.set(name, 30);
    local.push(header, bytes);
    const directory = new Uint8Array(46 + name.length), entry = new DataView(directory.buffer);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(14, 0x21, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, bytes.length, true);
    entry.setUint32(24, bytes.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, localSize, true);
    directory.set(name, 46);
    central.push(directory);
    localSize += header.length + bytes.length;
    centralSize += directory.length;
  }
  const end = new Uint8Array(22), endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localSize, true);
  return new File([...local, ...central, end], archiveName, { type: 'application/zip', lastModified: 0 });
}

/** Exactly one download gesture: multipage exports cannot be silently blocked as multiple automatic downloads. */
export function saveShareDownload(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Keep the URL alive long enough for the browser to consume the file, even if the dialog closes.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
