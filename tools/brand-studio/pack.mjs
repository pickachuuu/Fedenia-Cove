import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../brand/ideas');
const names = [];
for (const folder of ['svg', 'fonts']) {
  for (const name of await fs.readdir(path.join(root, folder))) names.push(`${folder}/${name}`);
}
for (const name of await fs.readdir(root)) if (name.endsWith('.json') || name === 'README.md') names.push(name);
for (const name of await fs.readdir(path.join(root, 'originals'))) if (name.endsWith('-extracted.svg')) names.push(`originals/${name}`);
const crcTable = Array.from({ length: 256 }, (_, i) => {
  let value = i;
  for (let j = 0; j < 8; j++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value >>> 0;
});
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
const entries = [], directory = [];
let offset = 0;
for (const name of names.sort()) {
  const filename = Buffer.from(name);
  const data = await fs.readFile(path.join(root, name));
  const compressed = deflateRawSync(data);
  const crc = crc32(data);
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x800, 6); header.writeUInt16LE(8, 8);
  header.writeUInt16LE(0x5c21, 12); header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(compressed.length, 18); header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(filename.length, 26);
  entries.push(header, filename, compressed);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x800, 8); central.writeUInt16LE(8, 10); central.writeUInt16LE(0x5c21, 14);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42);
  directory.push(central, filename);
  offset += header.length + filename.length + compressed.length;
}
const centralBuffer = Buffer.concat(directory);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10);
end.writeUInt32LE(centralBuffer.length, 12); end.writeUInt32LE(offset, 16);
await fs.writeFile(path.join(root, 'logo-pack.zip'), Buffer.concat([...entries, centralBuffer, end]));
console.log(`Packaged ${names.length} files in logo-pack.zip.`);
