// Word 97–2003 stores the main story in pieces referenced by the table stream.
export async function legacyWordText(buffer) {
  const { CFB } = await import('xlsx');
  const file = CFB.read(new Uint8Array(buffer), { type: 'array' });
  const stream = name => {
    const bytes = CFB.find(file, name)?.content;
    if (!bytes) throw new Error('Missing Word stream');
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  };
  const doc = stream('WordDocument');
  const flags = doc.getUint16(10, true);
  if (flags & 0x8100) throw new Error('Protected Word document');
  const table = stream(flags & 0x0200 ? '1Table' : '0Table');
  const storyLength = doc.getUint32(76, true);
  let offset = doc.getUint32(418, true);
  const end = offset + doc.getUint32(422, true);
  if (end > table.byteLength) throw new Error('Invalid Word table');
  while (offset < end && table.getUint8(offset) === 1) {
    offset += 3 + table.getUint16(offset + 1, true);
  }
  if (offset >= end || table.getUint8(offset) !== 2) throw new Error('Missing Word piece table');
  const size = table.getUint32(offset + 1, true);
  const pieces = (size - 4) / 12;
  offset += 5;
  if (!Number.isInteger(pieces) || pieces < 0 || offset + size > end) throw new Error('Invalid Word pieces');
  const result = [];
  for (let i = 0; i < pieces; i++) {
    const start = table.getUint32(offset + i * 4, true);
    if (start >= storyLength) break;
    const count = Math.min(storyLength, table.getUint32(offset + (i + 1) * 4, true)) - start;
    const location = table.getUint32(offset + (pieces + 1) * 4 + i * 8 + 2, true);
    const compressed = Boolean(location & 0x40000000);
    const from = (location & 0x3fffffff) / (compressed ? 2 : 1);
    const length = count * (compressed ? 1 : 2);
    if (length < 0 || from + length > doc.byteLength) throw new Error('Invalid Word text range');
    const bytes = new Uint8Array(doc.buffer, doc.byteOffset + from, length);
    result.push(new TextDecoder(compressed ? 'windows-1252' : 'utf-16le').decode(bytes));
  }
  return result.join('').replace(/[\r\u000b\u000c]/g, '\n').replace(/\u0007/g, '\t');
}
