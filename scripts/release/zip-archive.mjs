import fs from "node:fs";
import path from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

function collectFilesRelative(rootDir, currentDir = rootDir) {
  const results = [];
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) results.push(...collectFilesRelative(rootDir, full));
    else if (entry.isFile()) results.push(path.relative(rootDir, full).split(path.sep).join("/"));
  }
  return results.toSorted();
}

function zipEntryHeaders({ nameLen, method, checksum, compressedLen, rawLen, offset }) {
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(0x5421, 12);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(compressedLen, 18);
  local.writeUInt32LE(rawLen, 22);
  local.writeUInt16LE(nameLen, 26);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  local.copy(central, 6, 4, 28);
  central.writeUInt32LE(offset, 42);
  return { local, central };
}

/** Deterministic standard ZIP writer using Node's built-in deflate + CRC32. */
export function writeZipArchive(sourceDir, zipPath, options = {}) {
  const files = collectFilesRelative(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const relPath of files) {
    let raw = fs.readFileSync(path.join(sourceDir, relPath));
    if (options.transformEntry) raw = options.transformEntry(relPath, raw);
    const nameBuf = Buffer.from(relPath, "utf8");
    const compressed = deflateRawSync(raw, { level: 9 });
    const useDeflate = compressed.length < raw.length;
    const payload = useDeflate ? compressed : raw;
    const { local, central } = zipEntryHeaders({
      nameLen: nameBuf.length,
      method: useDeflate ? 8 : 0,
      checksum: crc32(raw) >>> 0,
      compressedLen: payload.length,
      rawLen: raw.length,
      offset,
    });
    localParts.push(local, nameBuf, payload);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(files.length, 8);
  endRecord.writeUInt16LE(files.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);

  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  fs.writeFileSync(zipPath, Buffer.concat([...localParts, centralDir, endRecord]));
}
