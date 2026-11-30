import {
  DEVICE_NAMES,
  DEVICE_SHORT_NAMES,
  deviceCounts,
  gameTitle,
  readyDownloads,
  savesForGame,
  matchesGame,
  progressTitle,
  compatibilityLabel,
  shareUrl,
  downloadUrl,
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
      fallback.textContent = "N64";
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
function countLabels(saves) {
  const counts = deviceCounts(saves);
  return Object.entries(DEVICE_SHORT_NAMES)
    .map(
      ([device, label]) =>
        `<span class="type-count type-${device}${counts[device] ? "" : " is-empty"}" data-device-count="${device}" data-count="${counts[device]}" title="${DEVICE_NAMES[device]}"><b>${counts[device]}</b> <span>${label}</span></span>`,
    )
    .join("");
}
function browse() {
  const params = new URLSearchParams(location.search);
  $("#search").value = params.get("q") || "";
  $("#device-filter").value = params.get("device") || "";
  for (const region of catalog.regions)
    $("#region-filter").add(
      new Option(region === "NTSC-U" ? "NTSC-U (USA)" : region, region),
    );
  $("#region-filter").value = params.get("region") || "";
  $("#ready-filter").checked = params.get("ready") === "1";
  $("#hero-stats").innerHTML = countLabels(catalog.saves);
  const shelfNote = document.createElement("p");
  shelfNote.className = "availability-note";
  shelfNote.textContent =
    "Each label counts available saves for that device. A zero means there is no download yet.";
  $("#game-grid").before(shelfNote);
  function render() {
    const filters = {
      q: $("#search").value,
      device: $("#device-filter").value,
      region: $("#region-filter").value,
      ready: $("#ready-filter").checked,
    };
    const games = catalog.games
      .filter((g) => matchesGame(catalog, g, filters))
      .sort(
        (a, b) =>
          b.ready_save_count - a.ready_save_count ||
          gameTitle(a).localeCompare(gameTitle(b)),
      );
    $("#game-grid").innerHTML = games
      .map(
        (game) =>
          `<a class="game-card" href="${gameLink(game)}" data-game-id="${escape(game.id)}"><div class="game-art">${cover(game)}</div><div class="game-card-copy"><h3>${escape(gameTitle(game))}</h3><div class="game-card-meta"><span class="region-tag">${escape(game.region)}</span></div><div class="save-type-counts" aria-label="Available saves by device">${countLabels(catalog.saves.filter((s) => game.save_ids.includes(s.id)))}</div></div></a>`,
      )
      .join("");
    $("#game-grid").setAttribute("aria-busy", "false");
    $("#results-count").textContent =
      `${games.length} ${games.length === 1 ? "game" : "games"}`;
    $("#empty-state").hidden = games.length !== 0;
    $("#clear-filters").hidden = !Object.values(filters).some(Boolean);
    const url = new URL(location.href);
    url.search = "";
    for (const [key, value] of Object.entries(filters))
      if (value) url.searchParams.set(key, value === true ? "1" : value);
    history.replaceState(null, "", url);
  }
  $("#filters").addEventListener("submit", (e) => e.preventDefault());
  $("#filters").addEventListener("input", render);
  function clear() {
    $("#filters").reset();
    render();
  }
  $("#clear-filters").addEventListener("click", clear);
  $("#empty-clear").addEventListener("click", clear);
  shareLinks();
  render();
}
function gamePage(id) {
  const game = catalog.games.find((g) => g.id === id);
  if (!game) throw new Error("Unknown game");
  const saves = savesForGame(catalog, game);
  const hasMemory = saves.some((s) => s.type === "memories");
  $("#game-content").innerHTML =
    `<a class="text-link back-link" href="./#archive">← All games</a><section class="game-intro"><div class="game-page-art">${cover(game, "eager")}</div><div><p class="eyebrow">${escape(game.region)}</p><h1>${escape(gameTitle(game))}</h1><p>${saves.length ? "Choose your progress. Download for your device." : "Be the first to share your progress."}</p><a class="button button-dark" data-share href="${escape(shareUrl(game))}">Share Your Memory <span aria-hidden="true" class="arrow-icon"></span></a></div></section><section aria-labelledby="progress-title"><div class="section-heading progress-heading"><h2 id="progress-title">${saves.length ? "Choose your save." : "A new shelf, waiting for a save."}</h2>${saves.length ? `<span>${saves.length} ${saves.length === 1 ? "save" : "saves"} available</span>` : ""}</div><div class="progress-list">${saves
      .map(
        (save) =>
          `<article class="progress-card" data-save-id="${escape(save.id)}"><div class="progress-copy"><h3>${escape(progressTitle(save))}</h3><p>${escape(save.description)}</p><p class="save-credit">Shared by ${escape(save.author)} · ${escape(compatibilityLabel(save))}${save.type === "memories" && save.compatibility.three_dos_version ? ` · Captured on 3DOS ${escape(save.compatibility.three_dos_version)}` : ""}</p></div>${readyDownloads(save).some((d) => d.delivery === "external") ? `<p class="archive-host-note">Prepared files hosted by N64GameSaves. Downloaded directly from the archive.</p>` : ""}<div class="device-downloads">${readyDownloads(
            save,
          )
            .map(
              (d) =>
                `<div class="device-option"><a class="button device-button device-${escape(d.device)}" href="${escape(downloadUrl(d, base))}" download="${escape(d.filename || "")}">${DEVICE_NAMES[d.device]} <span aria-hidden="true">↓</span></a>${["summercart64", "everdrive64"].includes(d.device) ? `<small>${save.type === "controller-pak" ? "Requires a physical Controller Pak" : d.device === "everdrive64" ? "X5 / X7 · OS 3.07–3.11" : "Cartridge save · SummerCart64"}</small>` : ""}<button type="button" class="text-button install-button" data-save="${escape(save.id)}" data-device="${escape(d.device)}">How to install</button></div>`,
            )
            .join(
              "",
            )}</div><details class="save-advanced"><summary>About this save</summary><p>Cartridge ID ${escape(save.cartridge_id)}${save.revision !== null ? ` · revision ${escape(save.revision)}` : ""}. ${escape(save.compatibility.notes)}</p><a href="${escape(save.source.page_url)}" target="_blank" rel="noopener noreferrer">Source &amp; author</a> · <a href="https://github.com/grayhex/Analogue3DSaves/blob/main/${escape(save.region + "/" + save.cartridge_id + "/" + save.type + "/" + save.id + ".json")}">Technical record</a></details></article>`,
      )
      .join(
        "",
      )}</div>${!hasMemory ? `<div class="device-downloads unavailable-download"><div class="device-option"><button class="button device-button device-analogue3d-memory" type="button" disabled aria-describedby="memory-unavailable">Analogue 3D Memory <span aria-hidden="true">↓</span></button><small id="memory-unavailable">Not available yet</small></div></div>` : ""}${!saves.length ? '<p class="availability-note">No verified downloads are available for this game yet. Historical sources with unresolved format or compatibility issues stay in the maintainer archive.</p>' : ""}</section>`;
  $("#game-content").setAttribute("aria-busy", "false");
  shareLinks(game);
  const dialog = $("#install-dialog");
  $("#close-install").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  document.querySelectorAll(".install-button").forEach((button) =>
    button.addEventListener("click", () => {
      const save = saves.find((s) => s.id === button.dataset.save);
      const download = readyDownloads(save).find(
        (d) => d.device === button.dataset.device,
      );
      $("#install-content").innerHTML =
        `<h2 id="install-title">${DEVICE_NAMES[download.device]}</h2><p>${escape(gameTitle(game))} · ${escape(progressTitle(save))}</p><ol class="installation-steps">${download.steps.map((step) => `<li>${escape(step)}</li>`).join("")}</ol><p class="install-test-note">${escape(compatibilityLabel(save))}.${download.menu_version ? ` Instructions checked against ${escape(menuLabel(download))}.` : ""}</p><a class="button device-button device-${escape(download.device)}" href="${escape(downloadUrl(download, base))}" download="${escape(download.filename || "")}">Download Save ↓</a>`;
      dialog.showModal();
    }),
  );
}
try {
  const responses = await Promise.all(
    ["data/catalog.json", "data/game-art.json"].map((path) =>
      fetch(asset(path)),
    ),
  );
  if (responses.some((r) => !r.ok)) throw new Error("Catalog unavailable");
  [catalog, art] = await Promise.all(responses.map((r) => r.json()));
  if (catalog.schema_version !== 4) throw new Error("Unsupported catalog");
  if (document.body.dataset.gameId) gamePage(document.body.dataset.gameId);
  else browse();
} catch (error) {
  if ($("#load-error")) $("#load-error").hidden = false;
  if ($("#game-content"))
    $("#game-content").innerHTML =
      '<h1>This game could not load.</h1><p>Please reload, or <a href="./">return to the archive</a>.</p>';
  if ($("#game-grid")) $("#game-grid").setAttribute("aria-busy", "false");
  if ($("#results-count"))
    $("#results-count").textContent = "Archive unavailable";
  console.error(error);
}
