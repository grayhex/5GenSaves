import { validateMcd } from "./ps1-model.mjs";

const shiftJis = new TextDecoder("shift_jis");
const ascii = new TextDecoder("ascii");
const untilNull = (bytes) =>
  bytes.includes(0) ? bytes.subarray(0, bytes.indexOf(0)) : bytes;
const wordLE = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
const wordBE = (bytes, at) => (bytes[at] << 8) | bytes[at + 1];

function iconPixels(bytes, block) {
  const iconType = bytes[block + 2];
  if (iconType < 0x11 || iconType > 0x13) return null;
  const rgba = new Uint8ClampedArray(16 * 16 * 4);
  const expand = (bits) => (bits << 3) | (bits >> 2);
  // The first 4-bit frame starts at 0x80; the RGB555 palette is at 0x60.
  for (let i = 0; i < 256; i++) {
    const packed = bytes[block + 0x80 + (i >> 1)];
    const color = wordLE(
      bytes,
      block + 0x60 + 2 * ((packed >> (4 * (i & 1))) & 15),
    );
    rgba.set(
      [
        expand(color & 31),
        expand((color >> 5) & 31),
        expand((color >> 10) & 31),
        color === 0 ? 0 : 255,
      ],
      i * 4,
    );
  }
  return rgba;
}
export function inspectMcdSlots(bytes) {
  validateMcd(bytes);
  const entries = [];
  let used = 0;
  for (let slot = 1; slot <= 15; slot++) {
    const flag = bytes[slot * 128];
    if (flag >= 0x51 && flag <= 0x53) used++;
    if (flag !== 0x51) continue;
    const block = slot * 8192;
    const code = ascii.decode(
      untilNull(bytes.subarray(slot * 128 + 10, slot * 128 + 30)),
    );
    const validHeader = bytes[block] === 83 && bytes[block + 1] === 67;
    const title = validHeader
      ? shiftJis.decode(untilNull(bytes.subarray(block + 4, block + 68))).trim()
      : "";
    entries.push({
      slot,
      code,
      title,
      icon: validHeader ? iconPixels(bytes, block) : null,
    });
  }
  return { used, entries };
}

// The Controller Pak font uses Nintendo's own character order, not ASCII.
const pakChars =
  " 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ!\"#'*+,-./:=?@。゛゜ァィゥェォッャュョヲンアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワガギグゲゴ";
const decodePak = (bytes) =>
  Array.from(untilNull(bytes), (code) => pakChars[code - 15] ?? "�")
    .join("")
    .trim();
export function inspectPakNotes(bytes) {
  if (bytes.length !== 32768) throw new Error("Invalid Controller Pak size.");
  const table = bytes.subarray(0x100, 0x200);
  if (
    table.some((value, i) => value !== bytes[0x200 + i]) ||
    (table.subarray(10).reduce((sum, value) => sum + value, 0) & 255) !==
      table[1]
  )
    throw new Error("Controller Pak directory checksum failed.");
  const entries = [],
    used = new Set();
  for (let slot = 0; slot < 16; slot++) {
    const offset = 0x300 + slot * 32;
    let page = wordBE(bytes, offset + 6);
    if (!page) continue;
    if (!(bytes[offset + 8] & 2))
      throw new Error("Invalid Controller Pak note.");
    let pages = 0;
    do {
      if (page < 5 || page >= 128 || used.has(page))
        throw new Error("Invalid Controller Pak page chain.");
      used.add(page);
      pages++;
      page = wordBE(table, page * 2);
    } while (page !== 1);
    const name = decodePak(bytes.subarray(offset + 16, offset + 32));
    const extension = decodePak(bytes.subarray(offset + 12, offset + 16));
    const code = ascii.decode(bytes.subarray(offset, offset + 4));
    entries.push({
      slot: slot + 1,
      code,
      title: name && (extension ? `${name}.${extension}` : name),
      pages,
    });
  }
  for (let i = 5; i < 128; i++) {
    if ((wordBE(table, i * 2) !== 3) !== used.has(i))
      throw new Error("Invalid Controller Pak allocation.");
  }
  return { free: 123 - used.size, entries };
}
