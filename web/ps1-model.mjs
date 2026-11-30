export const PS1_PROFILES = {
  "memcard-pro": { name: "MemCard PRO", directory: "MemoryCards" },
  "memcard-pro2": { name: "MemCard PRO2", directory: "PS1" },
};
export const PS1_REGIONS = {
  "NTSC-U": "USA",
  PAL: "Europe",
  "NTSC-J": "Japan",
};

export function installable(save) {
  return (
    save.compatibility.status === "format-validated" &&
    save.inspection.structure_valid &&
    !save.inspection.empty
  );
}
export function plannedCards(saves, profile = "memcard-pro", firstChannel = 8) {
  if (
    !PS1_PROFILES[profile] ||
    !Number.isInteger(firstChannel) ||
    firstChannel < 1 ||
    firstChannel > 8
  )
    throw new Error("Choose a supported device and channel 1–8.");
  const used = new Set(),
    result = [];
  for (const save of saves) {
    if (!Number.isInteger(save.ordinal) || save.ordinal < 0 || save.ordinal > 7)
      throw new Error("Too many cards for one game.");
    const channel = ((firstChannel - 1 + save.ordinal) % 8) + 1;
    for (const gameId of save.game_ids) {
      if (!/^[A-Z]{4}-[0-9]{5}$/.test(gameId))
        throw new Error("Invalid GameID.");
      const filename = `${gameId}-${channel}.mcd`;
      const path = `${PS1_PROFILES[profile].directory}/${gameId}/${filename}`;
      if (used.has(path))
        throw new Error(
          "Two source cards would use the same channel. Nothing has been written.",
        );
      used.add(path);
      result.push({ save, channel, filename, path });
    }
  }
  return result;
}
export async function digest(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export function validateMcd(bytes, strict = false) {
  if (bytes.length !== 131072 || bytes[0] !== 77 || bytes[1] !== 67)
    throw new Error("This is not an intact 128 KB PlayStation card.");
  for (let frame = 0; frame < 16; frame++) {
    let checksum = 0;
    for (let i = 0; i < 127; i++) checksum ^= bytes[frame * 128 + i];
    if (checksum !== bytes[frame * 128 + 127])
      throw new Error("Card directory checksum failed.");
  }
  if (!strict) return;
  const occupied = new Set();
  let files = 0;
  for (let first = 1; first <= 15; first++) {
    const flag = bytes[first * 128];
    if (![0x51, 0x52, 0x53, 0xa0, 0xa1, 0xa2, 0xa3].includes(flag))
      throw new Error("Card allocation needs review.");
    if (flag !== 0x51) continue;
    files++;
    if (bytes[first * 8192] !== 83 || bytes[first * 8192 + 1] !== 67)
      throw new Error("Save header needs review.");
    let block = first;
    while (true) {
      if (block < 1 || block > 15 || occupied.has(block))
        throw new Error("Card block chain is damaged.");
      occupied.add(block);
      const base = block * 128;
      if (![0x51, 0x52, 0x53].includes(bytes[base]))
        throw new Error("Card block chain points outside a save.");
      const next = bytes[base + 8] | (bytes[base + 9] << 8);
      if (next === 65535) break;
      block = next + 1;
    }
  }
  if (!files) throw new Error("This card contains no active saves.");
  for (let block = 1; block <= 15; block++)
    if ([0x51, 0x52, 0x53].includes(bytes[block * 128]) !== occupied.has(block))
      throw new Error("Card has orphaned allocated blocks.");
}
const cardCache = new Map();
export async function loadCard(save, { signal, fetcher = fetch } = {}) {
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  const url = save.source.url;
  if (
    !/^https:\/\/raw\.githubusercontent\.com\/(?:Pezz82\/MemCard-Pro-Packs|grayhex\/Analogue3DSaves)\/[0-9a-f]{40}\/(?:Individual(?:%20| )Games|PlayStation)\//.test(
      url,
    )
  )
    throw new Error("Unapproved card source.");
  const key = url + "/" + save.source.sha256;
  if (cardCache.has(key)) return cardCache.get(key);
  const response = await fetcher(url, {
    signal,
    credentials: "omit",
    cache: "force-cache",
  });
  if (!response.ok)
    throw new Error("The source card could not be downloaded. Please retry.");
  const data = new Uint8Array(await response.arrayBuffer());
  if (
    data.length !== save.source.size_bytes ||
    (await digest(data)) !== save.source.sha256
  )
    throw new Error("Card integrity check failed. Nothing has been installed.");
  validateMcd(data, installable(save));
  cardCache.set(key, data);
  return data;
}
export function matchesPs1(collection, game, filters) {
  const words = (filters.q || "")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (
    !words.every((word) =>
      `${game.title} ${game.game_ids.join(" ")}`.toLowerCase().includes(word),
    )
  )
    return false;
  if (filters.region && !game.regions.includes(filters.region)) return false;
  return (
    !filters.ready ||
    collection.saves.some((s) => game.save_ids.includes(s.id) && installable(s))
  );
}
export function ps1ShareUrl(game) {
  const params = new URLSearchParams({
    template: "submit-ps1-save.yml",
    title: game ? `[PS1 save] ${game.title}` : "[PS1 save] Share your progress",
  });
  if (game) {
    params.set("game", game.title);
    params.set("game_id", game.game_ids.join(", "));
  }
  return `https://github.com/grayhex/Analogue3DSaves/issues/new?${params}`;
}
