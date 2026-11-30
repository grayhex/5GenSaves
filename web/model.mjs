export const DEVICE_NAMES = {
  "analogue3d-memory": "Analogue 3D Memory",
  "analogue3d-controller-pak": "Analogue 3D Controller Pak",
  summercart64: "SummerCart64",
  everdrive64: "EverDrive 64",
};
export const DEVICE_SHORT_NAMES = {
  "analogue3d-memory": "A3D Mem",
  "analogue3d-controller-pak": "C-Pack",
  summercart64: "SC64",
  everdrive64: "ED64",
};
export function deviceCounts(saves) {
  const ids = Object.fromEntries(
    Object.keys(DEVICE_NAMES).map((device) => [device, new Set()]),
  );
  for (const save of saves) {
    for (const download of readyDownloads(save))
      ids[download.device].add(save.id);
  }
  return Object.fromEntries(
    Object.entries(ids).map(([device, values]) => [device, values.size]),
  );
}
export function gameTitle(save) {
  return (save.title || save.game)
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
export function readyDownloads(save) {
  if (
    save.installation.category === "experimental" ||
    ["incompatible", "unverified"].includes(save.compatibility.status)
  )
    return [];
  return (save.downloads || [])
    .filter((d) => {
      const compatible =
        d.media === save.type &&
        ((d.device === "analogue3d-memory" && save.type === "memories") ||
          (d.device === "analogue3d-controller-pak" &&
            save.type === "controller-pak") ||
          (["summercart64", "everdrive64"].includes(d.device) &&
            ["cartridge-save", "controller-pak"].includes(save.type)));
      if (!compatible) return false;
      if (d.delivery === "external")
        return (
          save.distribution.mode === "external" &&
          d.device !== "analogue3d-memory" &&
          /^https:\/\/raw\.githubusercontent\.com\/heyjonanderson\/N64GameSaves\/[0-9a-f]{40}\/saves\//.test(
            d.url,
          ) &&
          Boolean(d.verification)
        );
      return (
        save.distribution.mode === "bundled" &&
        save.distribution.permission !== "not-established" &&
        Boolean(save.distribution.evidence_url)
      );
    })
    .sort(
      (a, b) =>
        [
          "analogue3d-memory",
          "analogue3d-controller-pak",
          "summercart64",
          "everdrive64",
        ].indexOf(a.device) -
        [
          "analogue3d-memory",
          "analogue3d-controller-pak",
          "summercart64",
          "everdrive64",
        ].indexOf(b.device),
    );
}
export function downloadUrl(download, base) {
  return download.delivery === "external"
    ? download.url
    : new URL("data/" + download.path, base).href;
}
export function flashcartOffer(save) {
  const targets = readyDownloads(save).filter((d) =>
    ["summercart64", "everdrive64"].includes(d.device),
  );
  if (targets.length !== 2) return null;
  if (save.flashcart_bundle && targets.every((d) => d.delivery !== "external"))
    return { kind: "bundle", targets, download: save.flashcart_bundle };
  if (
    targets.every((d) => d.delivery === "external") &&
    targets[0].sha256 === targets[1].sha256
  )
    return {
      kind: targets[0].filename === targets[1].filename ? "file" : "choose",
      targets,
      download: targets[0],
    };
  return null;
}
export function savesForGame(catalog, game, device = "") {
  return catalog.saves
    .filter(
      (s) =>
        game.save_ids.includes(s.id) &&
        readyDownloads(s).some((d) => !device || d.device === device),
    )
    .sort(
      (a, b) =>
        Number(a.progress_label === "Untested") -
        Number(b.progress_label === "Untested"),
    );
}
export function matchesGame(catalog, game, filters = {}) {
  const q = (filters.q || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!q.every((word) => gameTitle(game).toLowerCase().includes(word)))
    return false;
  if (filters.region && game.region !== filters.region) return false;
  if (
    (filters.device || filters.ready) &&
    savesForGame(catalog, game, filters.device).length === 0
  )
    return false;
  return true;
}
export function progressTitle(save) {
  if (save.progress_label) return save.progress_label;
  if (/100\s*%/.test(save.description)) return "100% Completion";
  if (
    /all .*unlock|everything .*unlock|everything unlocked/i.test(
      save.description,
    )
  )
    return "All Unlockables";
  if (save.type === "memories") return "Checkpoint";
  return "Shared Progress";
}
export function compatibilityLabel(save) {
  return isHardwareTested(save)
    ? `Tested on 3DOS ${save.compatibility.three_dos_version}`
    : "Console restore not yet tested";
}
export function shareUrl(game) {
  const params = new URLSearchParams({
    template: "submit-save.yml",
    title: game ? `[Save] ${gameTitle(game)}` : "[Save] Share Your Memory",
  });
  if (game) params.set("game", gameTitle(game));
  return `https://github.com/grayhex/Analogue3DSaves/issues/new?${params}`;
}
