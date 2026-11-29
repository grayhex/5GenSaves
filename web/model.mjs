export const TYPE_NAMES = {
  "controller-pak": "Controller Pak",
  "cartridge-save": "Cartridge save",
  memories: "Memory",
};

export function gameTitle(save) {
  return save.game
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^Legend of Zelda, The - /, "The Legend of Zelda — ")
    .replace(/ - /g, " — ")
    .trim();
}

export function isHardwareTested(save) {
  return (
    save.compatibility.status === "hardware-verified" &&
    save.compatibility.hardware_tested === true
  );
}

export function delivery(save) {
  if (
    save.installation.category === "experimental" ||
    save.compatibility.status === "incompatible"
  )
    return "experimental";
  if (
    save.installation.category === "hardware-required" ||
    save.type === "cartridge-save"
  )
    return "hardware";
  if (
    save.distribution.mode === "bundled" ||
    (save.source.format === "raw" &&
      save.source.sha256 === save.artifact.sha256 &&
      save.source.size_bytes === save.artifact.size_bytes)
  )
    return "ready";
  return "browser";
}

export function compatibilityLabel(save) {
  if (isHardwareTested(save))
    return `Tested on 3DOS ${save.compatibility.three_dos_version}`;
  if (save.compatibility.status === "incompatible")
    return "Known compatibility issue";
  if (
    ["format-validated", "structurally-validated"].includes(
      save.compatibility.status,
    )
  )
    return "Format checked · Console test pending";
  return "Console test pending";
}

export function matchesFilters(save, filters) {
  const haystack = [
    save.game,
    save.description,
    save.author,
    save.cartridge_id,
    TYPE_NAMES[save.type],
  ]
    .join(" ")
    .toLocaleLowerCase();
  const words = (filters.q || "")
    .trim()
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.every((word) => haystack.includes(word))) return false;
  if (filters.type && save.type !== filters.type) return false;
  if (filters.region && save.region !== filters.region) return false;
  if (filters.game && save.game !== filters.game) return false;
  if (filters.delivery && delivery(save) !== filters.delivery) return false;
  if (filters.compatibility === "hardware" && !isHardwareTested(save))
    return false;
  if (
    filters.compatibility === "format" &&
    !["format-validated", "structurally-validated"].includes(
      save.compatibility.status,
    )
  )
    return false;
  if (
    filters.compatibility === "untested" &&
    (isHardwareTested(save) || save.compatibility.status === "incompatible")
  )
    return false;
  if (
    filters.compatibility === "issues" &&
    save.compatibility.status !== "incompatible"
  )
    return false;
  return true;
}
