import { cbc } from "@noble/ciphers/aes";
import { md5 } from "@noble/hashes/legacy";
import { unzipSync } from "fflate";

const SIZES = {
  "eeprom-4k": 512,
  "eeprom-16k": 2048,
  sram: 32768,
  flashram: 131072,
};
const bytes = (hex) =>
  Uint8Array.from(hex.match(/../g), (pair) => Number.parseInt(pair, 16));
const equal = (a, b) =>
  a.length === b.length && a.every((value, i) => value === b[i]);
const fail = (message) => {
  throw new Error(message);
};
const u16 = (data, offset) => (data[offset] << 8) | data[offset + 1];
const u32 = (data, offset) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(offset);

export async function sha256(data) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(digest, (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
}

function swap(data, width) {
  if (data.length % width) fail("The original has an unsupported byte layout.");
  const output = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += width) {
    for (let j = 0; j < width; j += 1) output[i + j] = data[i + width - j - 1];
  }
  return output;
}

function pak(data, format, options) {
  let output;
  if (format === "raw") {
    if (data.length !== 32768)
      fail("This Controller Pak has an unexpected size.");
    output = data.slice();
  } else if (format === "multipak") {
    if (
      ![131072, 262144].includes(data.length) ||
      !Number.isInteger(options.bank) ||
      options.bank < 0 ||
      options.bank >= data.length / 32768
    )
      fail("The archive has an unsupported Controller Pak layout.");
    output = data.slice(options.bank * 32768, (options.bank + 1) * 32768);
  } else if (format === "dexdrive") {
    if (
      new TextDecoder().decode(data.subarray(0, 12)) !== "123-456-STD\0" ||
      data.length < 5440 ||
      data.length > 36928 ||
      (data.length - 4160) % 256
    )
      fail("This is not the expected DexDrive file.");
    output = new Uint8Array(32768);
    const payload = data.subarray(4160);
    if (payload.length !== 32768) {
      if (!options.pad_free_pages) fail("This DexDrive archive is incomplete.");
      for (let page = payload.length / 256; page < 128; page += 1) {
        if (u16(payload, 256 + page * 2) !== 3)
          fail("The archive is missing save data.");
      }
    }
    output.set(payload);
    if (options.repair_dex_checksums) {
      for (const offset of [0x20, 0x60, 0x80, 0xc0]) {
        let sum = 0;
        for (let i = 0; i < 28; i += 2)
          sum = (sum + u16(output, offset + i)) & 65535;
        const inverse = (0xfff2 - sum) & 65535;
        if (
          u16(output, offset + 28) === sum &&
          u16(output, offset + 30) === (inverse ^ 12)
        ) {
          output[offset + 30] = inverse >> 8;
          output[offset + 31] = inverse & 255;
        }
      }
    }
  } else
    fail(
      "This save needs a preparation method the browser does not support yet.",
    );
  return output;
}

function gameshark(data, kind, slot) {
  if (
    !["eeprom-4k", "eeprom-16k"].includes(kind) ||
    data.length !== 36928 ||
    new TextDecoder().decode(data.subarray(0, 12)) !== "123-456-STD\0" ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot > 15
  )
    fail("This is not the expected cartridge backup.");
  const image = data.subarray(4160);
  if (!equal(image.subarray(256, 512), image.subarray(512, 768)))
    fail("The cartridge backup has conflicting page tables.");
  const entry = image.subarray(768 + slot * 32, 800 + slot * 32);
  if (!equal(entry.subarray(0, 6), bytes("3badd1e5fade")))
    fail("The expected cartridge backup note is missing.");
  const pages = [];
  let page = u16(entry, 6);
  while (page !== 1) {
    if (page < 5 || page >= 128 || pages.includes(page))
      fail("The cartridge backup has a broken page chain.");
    pages.push(page);
    page = u16(image, 256 + page * 2);
  }
  if (pages.length * 256 !== SIZES[kind])
    fail("The cartridge backup has an unexpected size.");
  const output = new Uint8Array(SIZES[kind]);
  pages.forEach((p, i) =>
    output.set(image.subarray(p * 256, (p + 1) * 256), i * 256),
  );
  return output;
}

function wii(data, member) {
  if (data.length < 0xf140 || !/^(EEP|RAM)_[A-Z0-9]{4}$/.test(member || ""))
    fail("This is not the expected Wii save.");
  const key = bytes("ab01b9d8e1622b08afbad84dbfc2a55d");
  const header = cbc(key, bytes("216712e6aa1f689f95c5a22324dc6a98"), {
    disablePadding: true,
  }).decrypt(data.subarray(0, 0xf0c0));
  const stored = header.slice(14, 30);
  header.set(bytes("0e65378199be4517ab06ec22451a5793"), 14);
  if (
    !equal(md5(header), stored) ||
    new TextDecoder().decode(header.subarray(32, 36)) !== "WIBN" ||
    !equal(data.subarray(0xf0c0, 0xf0c6), bytes("00000070426b"))
  )
    fail("The Wii save header could not be verified.");
  const count = u32(data, 0xf0cc);
  if (count < 1 || count > 1024)
    fail("The Wii save has an unsupported file list.");
  let offset = 0xf140;
  const found = [];
  for (let i = 0; i < count; i += 1) {
    const h = data.subarray(offset, offset + 128);
    if (h.length !== 128 || u32(h, 0) !== 0x03adf17e)
      fail("The Wii save is incomplete.");
    const size = u32(h, 4);
    const nameBytes = h.subarray(11, 80);
    const terminator = nameBytes.indexOf(0);
    const name = new TextDecoder().decode(
      nameBytes.subarray(0, terminator < 0 ? nameBytes.length : terminator),
    );
    const kind = h[10];
    if (![1, 2].includes(kind) || (kind === 2 && size))
      fail("The Wii save has an unsupported file entry.");
    const padded = Math.ceil(size / 64) * 64;
    if (offset + 128 + padded > data.length)
      fail("The Wii save is missing file data.");
    if (name === member && kind === 1)
      found.push(
        cbc(key, h.subarray(80, 96), { disablePadding: true })
          .decrypt(data.subarray(offset + 128, offset + 128 + padded))
          .slice(0, size),
      );
    offset += 128 + padded;
  }
  if (found.length !== 1)
    fail("The expected save was not found inside the Wii export.");
  return found[0];
}

function cartridge(data, kind, format, options) {
  const size = SIZES[kind];
  if (!size) fail("This cartridge uses an unsupported memory type.");
  let output = data;
  if (format === "dexdrive-gameshark")
    output = gameshark(data, kind, options.note_slot);
  else if (format === "wii-vc-export") output = wii(data, options.wii_member);
  else if (["retroarch", "retroarch-be"].includes(format)) {
    if (data.length !== 296960)
      fail("This is not the expected RetroArch file.");
    const spans = {
      "eeprom-4k": [0, 2048],
      "eeprom-16k": [0, 2048],
      sram: [0x20800, 0x28800],
      flashram: [0x28800, 0x48800],
    };
    output = data.subarray(...spans[kind]);
  } else if (
    !["raw", "project64", "everdrive", "everdrive-native", "wii-vc"].includes(
      format,
    )
  )
    fail("This cartridge save needs maintainer assistance.");
  const permitted = new Set([size]);
  if (
    kind.startsWith("eeprom") &&
    ["project64", "everdrive", "retroarch", "retroarch-be"].includes(format)
  )
    permitted.add(2048);
  if (["wii-vc", "wii-vc-export"].includes(format)) {
    if (kind.startsWith("eeprom")) {
      permitted.add(4096);
      permitted.add(16384);
    }
    if (kind === "flashram") permitted.add(262144);
  }
  if (!permitted.has(output.length))
    fail("The save size does not match this game.");
  if (output.length > size) {
    if (
      ![0, 170, 255].includes(options.padding_byte) ||
      !output.subarray(size).every((value) => value === options.padding_byte)
    )
      fail("Extra data in the original prevents safe preparation.");
    output = output.subarray(0, size);
  }
  if (["sram", "flashram"].includes(kind)) {
    if (["project64", "retroarch"].includes(format)) output = swap(output, 4);
    else if (format === "everdrive") output = swap(output, 2);
  }
  if (output.every((value) => value === output[0]))
    fail("This file contains a blank save.");
  return output.slice();
}

export async function prepareSave(item, input) {
  if (
    input.length !== item.source.size_bytes ||
    (await sha256(input)) !== item.source.sha256
  )
    fail(
      "This file does not match the archived original. Download the original linked above and select it again.",
    );
  let data = input;
  if (item.conversion.archive_member) {
    const member = item.conversion.archive_member;
    const files = unzipSync(data, {
      filter: (entry) =>
        entry.name === member && entry.originalSize <= 1024 * 1024,
    });
    if (!files[member]) fail("The expected save is missing from this ZIP.");
    data = files[member];
  }
  let output;
  if (item.type === "controller-pak")
    output = pak(data, item.source.format, item.conversion);
  else if (item.type === "cartridge-save")
    output = cartridge(
      data,
      item.memory_type,
      item.source.format,
      item.conversion,
    );
  else if (item.type === "memories" && item.source.format === "analogue-memory")
    output = data.slice();
  else fail("This save type is not supported by the browser yet.");
  if (
    output.length !== item.artifact.size_bytes ||
    (await sha256(output)) !== item.artifact.sha256
  )
    fail(
      "The prepared file failed its final check. Your original is unchanged. Please report this save to a maintainer.",
    );
  return output;
}
