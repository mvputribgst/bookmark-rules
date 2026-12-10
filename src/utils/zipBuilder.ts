export interface ZipFileEntry {
  name: string;
  content: string | Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16(view: DataView, offset: number, value: number) {
  view.setUint16(offset, value, true);
}

function writeUint32(view: DataView, offset: number, value: number) {
  view.setUint32(offset, value, true);
}

export interface ZipArchiveOptions {
  /** Optional single top-level directory name inside the ZIP so extraction never scatters loose files. */
  rootFolder?: string;
}

/**
 * Pure TypeScript zero-dependency Store-mode ZIP archive builder (PKZIP 2.0 compatible).
 * Produces valid .zip files readable by Windows Explorer, macOS Archive Utility, unzip, and Chrome/Brave.
 */
export function buildZipArchive(
  entries: ZipFileEntry[],
  options: ZipArchiveOptions = {},
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const cleanRoot = options.rootFolder
    ? options.rootFolder.replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/')
    : '';

  // Normalize file entries under optional rootFolder and collect unique parent directory entries
  const normalizedFiles = entries.map((entry) => {
    const cleanName = entry.name.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
    return {
      name: cleanRoot ? `${cleanRoot}/${cleanName}` : cleanName,
      content: entry.content,
      isDir: false,
    };
  });

  const dirSet = new Set<string>();
  for (const file of normalizedFiles) {
    const segments = file.name.split('/');
    for (let i = 1; i < segments.length; i++) {
      dirSet.add(`${segments.slice(0, i).join('/')}/`);
    }
  }

  const orderedEntries: Array<{ name: string; content: string | Uint8Array; isDir: boolean }> = [
    ...Array.from(dirSet)
      .sort((a, b) => a.localeCompare(b))
      .map((dirName) => ({ name: dirName, content: new Uint8Array(0), isDir: true })),
    ...normalizedFiles,
  ];

  for (const entry of orderedEntries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const checksum = entry.isDir ? 0 : crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + nameBytes + dataBytes)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(localHeader.buffer);
    writeUint32(localView, 0, 0x04034b50); // Local file header signature
    writeUint16(localView, 4, 20); // Version needed to extract
    writeUint16(localView, 6, 0x0800); // UTF-8 filename flag
    writeUint16(localView, 8, 0); // Compression method: 0 = Store
    writeUint16(localView, 10, 0); // Mod time
    writeUint16(localView, 12, 0x5921); // Mod date
    writeUint32(localView, 14, checksum);
    writeUint32(localView, 18, size);
    writeUint32(localView, 22, size);
    writeUint16(localView, 26, nameBytes.length);
    writeUint16(localView, 28, 0); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + nameBytes)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    writeUint32(centralView, 0, 0x02014b50); // Central directory signature
    writeUint16(centralView, 4, 20); // Version made by
    writeUint16(centralView, 6, 20); // Version needed
    writeUint16(centralView, 8, 0x0800); // UTF-8 flag
    writeUint16(centralView, 10, 0); // Compression: Store
    writeUint16(centralView, 12, 0);
    writeUint16(centralView, 14, 0x5921);
    writeUint32(centralView, 16, checksum);
    writeUint32(centralView, 20, size);
    writeUint32(centralView, 24, size);
    writeUint16(centralView, 28, nameBytes.length);
    writeUint16(centralView, 30, 0);
    writeUint16(centralView, 32, 0);
    writeUint16(centralView, 34, 0);
    writeUint16(centralView, 36, 0);
    // External file attributes: DOS directory bit (0x10) for folders, archive bit (0x20) for files
    writeUint32(centralView, 38, entry.isDir ? 0x10 : 0x20);
    writeUint32(centralView, 42, offset);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralDirectorySize = centralParts.reduce((sum, part) => sum + part.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  writeUint32(eocdView, 0, 0x06054b50); // EOCD signature
  writeUint16(eocdView, 4, 0);
  writeUint16(eocdView, 6, 0);
  writeUint16(eocdView, 8, orderedEntries.length);
  writeUint16(eocdView, 10, orderedEntries.length);
  writeUint32(eocdView, 12, centralDirectorySize);
  writeUint32(eocdView, 16, offset);
  writeUint16(eocdView, 20, 0);

  const totalLength = offset + centralDirectorySize + eocd.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;

  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);

  return output;
}
