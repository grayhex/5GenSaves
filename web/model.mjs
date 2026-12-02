import { progressBadges } from "./progress-badges.mjs";
import { repositoryUrl } from "./site.mjs";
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
      ids[download.device].add(save.content_id || save.id);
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
  const items = catalog.savesById
    ? game.save_ids.map((id) => catalog.savesById.get(id)).filter(Boolean)
    : catalog.saves.filter((s) => game.save_ids.includes(s.id));
  return items
    .filter((s) =>
      readyDownloads(s).some((d) => !device || d.device === device),
    )
    .sort(
      (a, b) =>
        Number(a.progress_label === "Untested") -
        Number(b.progress_label === "Untested"),
    );
}
export function progressVariants(catalog, game) {
  const groups = new Map();
  for (const save of savesForGame(catalog, game)) {
    // A native snapshot is a separate contribution with its own progress.
    const identity =
      save.type === "memories" ? save.id : save.content_id || save.id;
    const key = `${save.type}/${identity}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(save);
  }
  return [...groups.values()]
    .map((sources) => {
      const primary =
        sources.find((s) => s.distribution.mode === "bundled") || sources[0];
      const description =
        sources.find((s) => s.progress_evidence_url) ||
        sources.find((s) => s.progress_label !== "Untested") ||
        primary;
      return {
        ...primary,
        description: description.description,
        progress_label: description.progress_label,
        progress_evidence_url: description.progress_evidence_url,
        description_source: description.source.page_url,
        equivalent_sources: sources.map((s) => ({
          id: s.id,
          url: s.source.page_url,
        })),
      };
    })
    .sort(
      (a, b) =>
        Number(a.progress_label === "Untested") -
        Number(b.progress_label === "Untested"),
    );
}
export function mediumLabel(save) {
  return save.type === "controller-pak"
    ? "Controller Pak save"
    : save.type === "cartridge-save"
      ? "Cartridge save"
      : "Analogue 3D Memory";
}
export function testReportUrl(save, game) {
  const title = gameTitle(game || save);
  const params = new URLSearchParams({
    template: "report-save.yml",
    title: `[Test report] ${title}`,
    save_id: save.id,
    game: title,
  });
  return `${repositoryUrl}/issues/new?${params}`;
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
  const badges = progressBadges(save);
  const primary = badges.find((b) => b.id === "complete") || badges[0];
  if (primary) return primary.label;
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
  return `${repositoryUrl}/issues/new?${params}`;
}
