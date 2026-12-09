import "./site-shell.mjs";
import { renderShelf } from "./storefront.mjs";
import { chooseQueue, indexQueueCatalog, n64QueueOptions } from "./queue-ui.mjs";
import { showSavePreview } from "./preview-ui.mjs";
import { loadN64Download } from "./n64-sd.mjs";
import { t, translatePage } from "./i18n.mjs";
import {
  progressBadges,
  badgeHeading,
  badgesHtml,
} from "./progress-badges.mjs";
import { repositoryUrl } from "./site.mjs";
import { progressTabs, numberedProgress } from "./progress-tabs.mjs";
import { openN64Install } from "./n64-install-ui.mjs";
import {
  initPlayStation,
  browsePlayStation,
  playStationGame,
} from "./ps1-ui.mjs";
import {
  DEVICE_NAMES,
  deviceCounts,
  gameTitle,
  readyDownloads,
  matchesGame,
  savesForGame,
  progressTitle,
  compatibilityLabel,
  shareUrl,
  downloadUrl,
  flashcartOffer,
  progressVariants,
  mediumLabel,
  testReportUrl,
} from "./model.mjs";
const $ = (s) => document.querySelector(s);
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const base = new URL(".", document.baseURI);
const asset = (path) => new URL(path, base).href;
const gameLink = (game) => asset(`games/${game.id}/`);
document.addEventListener(
  "error",
  (event) => {
    if (
      event.target instanceof HTMLImageElement &&
      event.target.classList.contains("game-cover")
    ) {
      const fallback = document.createElement("div");
      fallback.className = "cover-placeholder";
      fallback.setAttribute("aria-label", "Box art unavailable");
      fallback.textContent = event.target.dataset.coverLabel || "N64";
      event.target.replaceWith(fallback);
    }
  },
  true,
);
function menuLabel(download) {
  if (!download.menu_version) return "";
  return download.device === "everdrive64" ||
    download.menu_version.startsWith("N64FlashcartMenu")
    ? download.menu_version
    : `N64FlashcartMenu ${download.menu_version}`;
}
function buttonIcon(device) {
  return `<img class="button-icon" src="${asset(`assets/icons/${device}.png`)}" alt="" aria-hidden="true" width="64" height="64">`;
}
function unavailableDevice(device, onAnotherTab = false) {
  const content =
    device === "flashcarts"
      ? `<span class="flashcart-icons">${buttonIcon("summercart64")}${buttonIcon("everdrive64")}</span><span>SC64 / ED64</span>`
      : `${buttonIcon(device)}<span>${DEVICE_NAMES[device]}</span>`;
  return `<div class="device-option"><button class="button device-button device-${device}" type="button" disabled aria-label="${device === "flashcarts" ? "SummerCart64 / EverDrive 64" : DEVICE_NAMES[device]}">${content}</button><small>${onAnotherTab ? "See another save tab" : "Not available yet"}</small></div>`;
}
function sdButton(save, device) {
  return `<button type="button" class="text-button sd-install-button" data-n64-sd="${escape(device)}" data-save="${escape(save.id)}"${window.showDirectoryPicker ? "" : ' disabled title="Use Chrome or Edge for direct SD installation"'}>Install to SD Card</button>`;
}
function deviceOption(save, d) {
  return `<div class="device-option"><a class="button device-button device-${escape(d.device)}" href="${escape(downloadUrl(d, base))}" download="${escape(d.filename || "")}">${buttonIcon(d.device)}<span>${DEVICE_NAMES[d.device]}</span></a>${sdButton(save, d.device)}${["summercart64", "everdrive64"].includes(d.device) ? `<small>${save.type === "controller-pak" ? "Requires a physical Controller Pak" : d.device === "everdrive64" ? "X5 / X7 · OS 3.07–3.11" : "Cartridge save · SummerCart64"}</small>` : ""}<button type="button" class="text-button install-button" data-save="${escape(save.id)}" data-device="${escape(d.device)}">How to install</button></div>`;
}
function flashcartButton(save, offer) {
  const content = `<span class="flashcart-icons">${buttonIcon("summercart64")}${buttonIcon("everdrive64")}</span><span>SC64 / ED64</span>`;
  const classes = 'class="button device-button device-flashcarts"';
  return offer.kind === "choose"
    ? `<button ${classes} type="button" data-choose-flashcart="${escape(save.id)}" aria-label="SummerCart64 / EverDrive 64">${content}</button>`
    : `<a ${classes} href="${escape(downloadUrl(offer.download, base))}" download="${escape(offer.kind === "bundle" ? save.id + "-SC64-ED64.zip" : offer.download.filename)}" aria-label="SummerCart64 / EverDrive 64">${content}</a>`;
}
function downloadOptions(save, otherDevices = new Set()) {
  const downloads = save ? readyDownloads(save) : [];
  const native = ["analogue3d-memory", "analogue3d-controller-pak"]
    .map((device) => {
      const d = downloads.find((d) => d.device === device);
      return d
        ? deviceOption(save, d)
        : unavailableDevice(device, otherDevices.has(device));
    })
    .join("");
  const targets = downloads.filter((d) =>
    ["summercart64", "everdrive64"].includes(d.device),
  );
  const offer = save && flashcartOffer(save);
  const flash = offer
    ? `<div class="device-option">${flashcartButton(save, offer)}${sdButton(save, "flashcarts")}<small>${save.type === "controller-pak" ? "Controller Pak · requires a physical Pak" : offer.kind === "choose" ? "Cartridge save · choose your device" : "Cartridge save · both flashcarts"}</small><button class="text-button install-button" type="button" data-save="${escape(save.id)}" data-device="flashcarts">How to install</button></div>`
    : targets.length
      ? `<div class="flashcart-alternatives">${targets.map((d) => deviceOption(save, d)).join("")}</div>`
      : unavailableDevice(
          "flashcarts",
          otherDevices.has("summercart64") || otherDevices.has("everdrive64"),
        );
  return native + flash;
}
let catalog, art;
function cover(game, loading = "lazy") {
  const entry = game.cartridge_ids.map((id) => art[id]).find(Boolean);
  return entry
    ? `<img class="game-cover" src="${escape(entry.image_url)}" alt="${escape(gameTitle(game))} original box art" loading="${loading}" decoding="async" referrerpolicy="no-referrer">`
    : `<div class="cover-placeholder" aria-label="Box art unavailable"><span>N64</span></div>`;
}
function shareLinks(game) {
  document
    .querySelectorAll("[data-share]")
    .forEach((a) => (a.href = shareUrl(game)));
}
function browse() {
  const counts = deviceCounts(catalog.saves);
  const devices = { "analogue3d-memory": "A3D Mem", "analogue3d-controller-pak": "C-Pak", summercart64: "SC64", everdrive64: "ED64" };
  const readyCount = catalog.games.filter((game) => game.ready_save_count > 0).length;
  const variants = new Map(catalog.games.map((game) => [game.id, progressVariants(catalog, game)]));
  const ordered = [...catalog.games].sort((a, b) => b.ready_save_count - a.ready_save_count || gameTitle(a).localeCompare(gameTitle(b)));
  shareLinks();
  renderShelf({
    platform: "nintendo-64", games: ordered, readyCount,
    chips: Object.entries(devices).filter(([id]) => counts[id]).map(([id, label]) => ({ id, label, count: counts[id] })),
    regions: catalog.regions.map((id) => [id, id]),
    matches: (game, filters) => (filters.q.trim() || game.ready_save_count > 0) && matchesGame(catalog, game, filters),
    queueOptions: (game, device) => n64QueueOptions(variants.get(game.id), device),
    gameCard(game) {
      const available = deviceCounts(variants.get(game.id));
      const labels = Object.entries(devices).filter(([id]) => available[id]).map(([id, label]) =>
        `<span class="type-count type-${id}" data-device-count="${id}" data-count="${available[id]}" title="${DEVICE_NAMES[id]}">${label}</span>`).join("");
      return `<a class="game-card" href="${gameLink(game)}" data-game-id="${escape(game.id)}"><div class="game-art">${cover(game)}</div><div class="game-card-copy"><h3 data-source-text>${escape(gameTitle(game))}</h3><div class="game-card-meta"><span class="region-tag">${escape(game.region)}</span></div><div class="save-type-counts" aria-label="Available saves by device">${labels}</div></div></a>`;
    },
  });
}
function gamePage(id) {
  const game = catalog.games.find((g) => g.id === id);
  if (!game) throw new Error("Unknown game");
  const saves = progressVariants(catalog, game);
  const titles = numberedProgress(saves, progressTitle);
  const needsMemory = !saves.some((save) => save.type === "memories");
  const memoryInvite = needsMemory
    ? `<p class="memory-invite">Have an Analogue 3D capture? <a href="${escape(shareUrl(game))}">Share the first Memory for this game</a>.</p>`
    : "";

  $("#game-content").innerHTML =
    `<a class="text-link back-link" href="./#archive">← All games</a><section class="game-intro"><div class="game-page-art">${cover(game, "eager")}</div><div><p class="eyebrow">${escape(game.region)}</p><h1>${escape(gameTitle(game))}</h1><p>${saves.length ? "Choose your progress. Download for your device." : "Be the first to share your progress."}</p><a class="button button-dark" data-share href="${escape(shareUrl(game))}">Share Your Memory <span aria-hidden="true" class="arrow-icon"></span></a></div></section><section aria-labelledby="progress-title"><div class="section-heading progress-heading"><h2 id="progress-title">${saves.length ? "Choose your save." : "A new shelf, waiting for a save."}</h2>${saves.length ? `<span>${saves.length} ${saves.length === 1 ? "save" : "saves"} available</span>` : ""}</div><div class="progress-list">${saves
      .map((save, index) => {
        const otherDevices = new Set(
          saves
            .filter((item) => item.id !== save.id)
            .flatMap((item) =>
              readyDownloads(item).map((download) => download.device),
            ),
        );
        const title = titles[index],
          badges = progressBadges(save);
        return `<article class="progress-card" data-save-id="${escape(save.id)}"><div class="progress-copy"><p class="save-medium">${mediumLabel(save)}</p>${badgeHeading(title, badges, escape(title))}${badgesHtml(badges, title)}<p>${escape(save.description)}</p><p class="content-scope">All available downloads in this row contain the same game progress.</p><p class="save-credit">Shared by ${escape(save.author)} · ${escape(compatibilityLabel(save))}${save.type === "memories" && save.compatibility.three_dos_version ? ` · Captured on 3DOS ${escape(save.compatibility.three_dos_version)}` : ""}</p></div>${readyDownloads(save).some((d) => d.delivery === "external") ? `<p class="archive-host-note">Download source: N64GameSaves.</p>` : ""}<div class="device-downloads">${downloadOptions(save, otherDevices)}</div><div class="save-tools">${save.type === "controller-pak" ? `<button type="button" class="text-button" data-pak-preview="${escape(save.id)}">${t("preview")}</button>` : ""}<button type="button" class="text-button" data-n64-queue="${escape(save.id)}">${t("queueAdd")}</button></div><a class="report-save-link text-link" href="${escape(testReportUrl(save))}">Tested this save? Add progress details <span aria-hidden="true" class="arrow-icon"></span></a><details class="save-advanced"><summary>About this save</summary><p>Cartridge ID ${escape(save.cartridge_id)}${save.revision !== null ? ` · revision ${escape(save.revision)}` : ""}. ${escape(save.compatibility.notes)}</p><a href="${escape(save.source.page_url)}" target="_blank" rel="noopener noreferrer">Source &amp; author</a> · <a href="${repositoryUrl}/blob/main/${escape(save.region + "/" + save.cartridge_id + "/" + save.type + "/" + save.id + ".json")}">Technical record</a>${save.description_source !== save.source.page_url ? ` · <a href="${escape(save.description_source)}" target="_blank" rel="noopener noreferrer">Progress description source</a>` : ""}${save.progress_evidence_url ? ` · <a href="${escape(save.progress_evidence_url)}" target="_blank" rel="noopener noreferrer">Player progress report</a>` : ""}${save.equivalent_sources.length > 1 ? `<p>Identical game content from ${save.equivalent_sources.length} sources, shown once. Filesystem headers may differ.</p>` : ""}</details></article>`;
      })
      .join(
        "",
      )}</div>${!saves.length ? `<div class="device-downloads">${downloadOptions(null)}</div>` : ""}${!saves.length ? '<p class="availability-note">No verified downloads are available for this game yet. Historical sources with unresolved format or compatibility issues stay in the maintainer archive.</p>' : ""}${memoryInvite}</section>`;
  $("#game-content").setAttribute("aria-busy", "false");
  shareLinks(game);
  progressTabs($("#game-content"), titles);
  translatePage($("#game-content"));
  document.querySelectorAll("[data-pak-preview]").forEach((button) => {
    const save = saves.find((item) => item.id === button.dataset.pakPreview);
    button.onclick = () => showSavePreview("mpk", async (options) =>
      (await loadN64Download(save, readyDownloads(save)[0], base, options)).bytes);
  });
  document.querySelectorAll("[data-n64-queue]").forEach((button) => {
    const save = saves.find((item) => item.id === button.dataset.n64Queue);
    button.onclick = () => chooseQueue(gameTitle(game), n64QueueOptions([save]));
  });
  document.querySelectorAll("[data-n64-sd]").forEach(
    (button) =>
      (button.onclick = () => {
        const save = saves.find((s) => s.id === button.dataset.save);
        const targets = readyDownloads(save).filter((d) =>
          button.dataset.n64Sd === "flashcarts"
            ? ["summercart64", "everdrive64"].includes(d.device)
            : d.device === button.dataset.n64Sd,
        );
        openN64Install(save, targets, base);
      }),
  );
  const dialog = $("#install-dialog");
  $("#close-install").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  function showFlashcarts(save) {
    const offer = flashcartOffer(save);
    const steps =
      offer.kind === "bundle"
        ? offer.download.steps
        : Object.fromEntries(offer.targets.map((d) => [d.device, d.steps]));
    $("#install-content").innerHTML =
      `<h2 id="install-title">SummerCart64 / EverDrive 64</h2><p>${escape(gameTitle(game))} · ${escape(progressTitle(save))}</p><p>${offer.kind === "bundle" ? "The ZIP contains the same save in two device folders. Open only the folder for your flashcart." : offer.kind === "choose" ? "The save data is identical. Choose your device to download the correct filename." : "One Controller Pak file works with both flashcarts. Both require a physical Controller Pak."}</p>${offer.kind !== "choose" ? flashcartButton(save, offer) : ""}<div class="flashcart-instructions">${offer.targets.map((d) => `<section><h3>${DEVICE_NAMES[d.device]}</h3>${offer.kind === "choose" ? `<a class="button device-button device-${d.device}" href="${escape(downloadUrl(d, base))}" download="${escape(d.filename)}">${buttonIcon(d.device)}<span>Download for ${DEVICE_NAMES[d.device]}</span></a>` : ""}<ol class="installation-steps">${steps[d.device].map((step) => `<li>${escape(step)}</li>`).join("")}</ol></section>`).join("")}</div><p class="install-test-note">${escape(compatibilityLabel(save))}.</p>`;
    translatePage(dialog);
    dialog.showModal();
  }
  document
    .querySelectorAll("[data-choose-flashcart]")
    .forEach((button) =>
      button.addEventListener("click", () =>
        showFlashcarts(
          saves.find((s) => s.id === button.dataset.chooseFlashcart),
        ),
      ),
    );
  document.querySelectorAll(".install-button").forEach((button) =>
    button.addEventListener("click", () => {
      const save = saves.find((s) => s.id === button.dataset.save);
      if (button.dataset.device === "flashcarts") {
        showFlashcarts(save);
        return;
      }
      const download = readyDownloads(save).find(
        (d) => d.device === button.dataset.device,
      );
      $("#install-content").innerHTML =
        `<h2 id="install-title">${DEVICE_NAMES[download.device]}</h2><p>${escape(gameTitle(game))} · ${escape(progressTitle(save))}</p><ol class="installation-steps">${download.steps.map((step) => `<li>${escape(step)}</li>`).join("")}</ol><p class="install-test-note">${escape(compatibilityLabel(save))}.${download.menu_version ? ` Instructions checked against ${escape(menuLabel(download))}.` : ""}</p><a class="button device-button device-${escape(download.device)}" href="${escape(downloadUrl(download, base))}" download="${escape(download.filename || "")}">${buttonIcon(download.device)}<span>Download Save</span></a>`;
      translatePage(dialog);
      dialog.showModal();
    }),
  );
}
try {
  const gameId = document.body.dataset.gameId;
  const platform =
    gameId?.startsWith("ps1-") ||
    (!gameId &&
      new URLSearchParams(location.search).get("platform") === "playstation")
      ? "playstation"
      : "nintendo-64";
  const artFile = platform === "playstation" ? "ps1-art.json" : "game-art.json";
  const [payload, artwork] = await Promise.all([
    fetch(asset(`data/browse-${platform}.json`), { cache: "no-cache" }).then(
      (response) => {
        if (!response.ok) throw new Error("Catalog unavailable");
        return response.json();
      },
    ),
    fetch(asset(`data/${artFile}`))
      .then((response) => (response.ok ? response.json() : {}))
      .catch(() => ({})),
  ]);
  catalog = payload;
  if (catalog.schema_version !== 4) throw new Error("Unsupported catalog");
  indexQueueCatalog(platform, payload);
  document.documentElement.dataset.platform = platform;
  document.querySelectorAll("a[data-platform]").forEach((link) => {
    if (link.dataset.platform === platform)
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (platform === "playstation") {
    initPlayStation(catalog.playstation, artwork);
    if (gameId) playStationGame(gameId);
    else browsePlayStation();
  } else {
    catalog.savesById = new Map(catalog.saves.map((save) => [save.id, save]));
    art = artwork;
    if (gameId) gamePage(gameId);
    else browse();
  }
} catch {
  if ($("#load-error")) $("#load-error").hidden = false;
  if ($("#game-content"))
    $("#game-content").innerHTML =
      '<h1>This game could not load.</h1><p>Please reload, or <a href="./">return to the archive</a>.</p>';
  if ($("#game-grid")) $("#game-grid").setAttribute("aria-busy", "false");
  if ($("#results-count"))
    $("#results-count").textContent = t("retryLoad");
  translatePage();
}
