import { prepareSave, sha256 } from "./conversion.mjs";
import {
  gameTitle,
  TYPE_NAMES,
  delivery,
  compatibilityLabel,
  isHardwareTested,
  matchesFilters,
} from "./model.mjs";

const $ = (selector) => document.querySelector(selector);
const escapeHTML = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const safeURL = (value) => {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("Unsupported source link.");
  return url.href;
};
const deliveryNames = {
  ready: "Ready to copy",
  browser: "Prepare in browser",
  hardware: "Hardware required",
  experimental: "Experimental",
};
const filterInputs = {
  q: "#search",
  type: "#type-filter",
  delivery: "#delivery-filter",
  game: "#game-filter",
  region: "#region-filter",
  compatibility: "#compatibility-filter",
};
let catalog;
let artwork;
let currentSave;
let generation = 0;
let downloadURL;
let fetchController;
let lastFocused;

function imageMarkup(save, className = "") {
  const art = artwork[save.cartridge_id];
  if (!art) return "";
  return `<img class="${className}" src="${escapeHTML(safeURL(art.image_url))}" width="400" height="285" loading="lazy" alt="${escapeHTML(gameTitle(save))} USA box art">`;
}

function filtersFromForm() {
  return Object.fromEntries(
    Object.entries(filterInputs).map(([key, selector]) => [
      key,
      $(selector).value,
    ]),
  );
}

function render() {
  const filters = filtersFromForm();
  const saves = catalog.saves.filter((save) => matchesFilters(save, filters));
  const grid = $("#save-grid");
  grid.innerHTML = saves
    .map((save) => {
      const kind = delivery(save);
      return `<article class="save-card" data-save-id="${escapeHTML(save.id)}" aria-labelledby="title-${escapeHTML(save.id)}">
      <button class="cover-button" type="button" data-open="${escapeHTML(save.id)}" aria-label="View ${escapeHTML(gameTitle(save))} save"><span class="cover-fallback" aria-hidden="true">${escapeHTML(gameTitle(save))}</span>${imageMarkup(save)}</button>
      <span class="delivery-badge ${kind}">${deliveryNames[kind]}</span>
      <p class="card-meta">${save.region === "NTSC-U" ? "USA · NTSC-U" : escapeHTML(save.region)} &nbsp;/&nbsp; ${TYPE_NAMES[save.type] || escapeHTML(save.type)}</p>
      <h3 id="title-${escapeHTML(save.id)}"><button class="title-button" type="button" data-open="${escapeHTML(save.id)}">${escapeHTML(gameTitle(save))}</button></h3>
      <p class="card-description">${escapeHTML(save.description)}</p>
      <p class="card-author">Shared by <span>${escapeHTML(save.author)}</span></p>
      <div class="card-bottom"><p class="compatibility-line"><span class="status-dot" aria-hidden="true"></span>${escapeHTML(compatibilityLabel(save))}</p><button class="card-download" type="button" data-open="${escapeHTML(save.id)}">Download Save <span aria-hidden="true">↓</span></button></div>
    </article>`;
    })
    .join("");
  grid.querySelectorAll("img").forEach((image) =>
    image.addEventListener(
      "error",
      () => {
        image.hidden = true;
      },
      { once: true },
    ),
  );
  grid.setAttribute("aria-busy", "false");
  $("#results-count").textContent =
    `${saves.length} ${saves.length === 1 ? "save" : "saves"}${saves.length === catalog.saves.length ? " in the archive" : ` found · ${catalog.saves.length} in the archive`}`;
  $("#empty-state").hidden = saves.length !== 0;
  $("#clear-filters").hidden = !Object.values(filters).some(Boolean);
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  history.replaceState(
    null,
    "",
    `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`,
  );
}

function clearFilters() {
  Object.values(filterInputs).forEach((selector) => {
    $(selector).value = "";
  });
  render();
}

function setStatus(message, error = false) {
  $("#download-status").textContent = message;
  $("#download-status").classList.toggle("error", error);
}

function cleanupDownload() {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  downloadURL = undefined;
  $("#result-download").hidden = true;
  $("#result-download").removeAttribute("href");
}

function outputName(save) {
  if (
    save.type === "cartridge-save" &&
    $("#device-choice")?.value === "summercart"
  )
    return `${gameTitle(save).replace(/[^\w\s.!'-]/g, "-")} (USA).sav`;
  return save.artifact.path.split("/").at(-1);
}

function installationMarkup(save) {
  if (save.type === "controller-pak")
    return `<div class="install-steps"><h3>Copy it to your Analogue SD card</h3><ol><li>Back up your current SD card. Start this cartridge once to create its game folder, then shut down.</li><li>Find the folder ending in <code>${escapeHTML(save.cartridge_id)}</code> inside <code>Library/N64/Games/</code>. Replace its <code>controller_pak.img</code> with your downloaded file. This replaces the whole virtual pak.</li><li>Safely eject the card. Enable the virtual Controller Pak and load the save in the game.</li></ol><a class="text-link" href="guide.html#controller-pak">Full installation guide</a></div>`;
  if (save.type === "memories")
    return `<div class="install-steps"><h3>Copy the original Memory</h3><ol><li>Back up the SD card. Match this game's exact cartridge ID <code>${escapeHTML(save.cartridge_id)}</code>, revision and 3DOS version.</li><li>Copy the complete PNG into its existing folder under <code>Memories/N64/</code>. Keep the original filename.</li><li>Safely eject the card and restore the Memory from the console menu.</li></ol><a class="text-link" href="guide.html#memories">Full installation guide</a></div>`;
  return `<div class="install-steps"><h3>This save needs equipment</h3><ol><li>Use a SummerCart64 or a programmer that supports this game's cartridge save memory.</li><li>Back up your device's current save before copying or writing this file. For SummerCart64, match the save name to your own game's filename.</li><li>Load the game and check the progress. You can then capture an original Memory on Analogue 3D.</li></ol><a class="text-link" href="guide.html#cartridge-saves">Read the hardware guide before installing</a></div>`;
}

function openSave(id) {
  const save = catalog.saves.find((entry) => entry.id === id);
  if (!save) return;
  fetchController?.abort();
  generation += 1;
  currentSave = save;
  cleanupDownload();
  lastFocused = document.activeElement;
  const kind = delivery(save);
  const hardware = save.type === "cartridge-save";
  const revision = save.revision ?? "Unconfirmed";
  const firmware = save.compatibility.three_dos_version ?? "Not recorded";
  const tested = isHardwareTested(save);
  $("#save-details").innerHTML =
    `<div class="detail-heading">${imageMarkup(save, "detail-cover")}<div><p class="card-meta">${save.region === "NTSC-U" ? "USA · NTSC-U" : escapeHTML(save.region)} / ${TYPE_NAMES[save.type]}</p><h2 id="dialog-title">${escapeHTML(gameTitle(save))}</h2></div></div>
    <p class="detail-description">${escapeHTML(save.description)}</p>
    <p class="detail-author">Shared by ${escapeHTML(save.author)}. Progress description supplied by the source.</p>
    <div class="detail-info"><span>${escapeHTML(compatibilityLabel(save))}</span><a href="${escapeHTML(safeURL(save.source.page_url))}" target="_blank" rel="noopener noreferrer">Original source</a>${tested && save.compatibility.evidence_url ? `<a href="${escapeHTML(safeURL(save.compatibility.evidence_url))}" target="_blank" rel="noopener noreferrer">Test report</a>` : ""}</div>
    <p class="setup-notice ${hardware ? "hardware" : ""}">${hardware ? "A SummerCart64 or cartridge programmer is required. This file cannot be restored from the Memories menu." : kind === "experimental" ? "Experimental compatibility. Read the source notes before using this save." : kind === "browser" ? "An SD-card save. Your browser prepares the original archive into the right file." : "This file is ready to copy to the matching folder on your SD card."}</p>
    ${hardware ? '<label class="device-select">Prepare for<select id="device-choice"><option value="summercart">SummerCart64 (.sav)</option><option value="programmer">Cartridge programmer (RAW)</option></select></label>' : ""}
    <details class="technical-details"><summary>Game identity and compatibility notes</summary><dl><dt>Cartridge ID</dt><dd>${escapeHTML(save.cartridge_id)}</dd><dt>Revision</dt><dd>${escapeHTML(revision)}</dd><dt>3DOS</dt><dd>${escapeHTML(firmware)}</dd><dt>Notes</dt><dd>${escapeHTML(save.compatibility.notes)}</dd><dt>File checks</dt><dd>Original and prepared file checked against the catalog’s SHA-256.</dd></dl></details>`;
  $("#installation-help").innerHTML = installationMarkup(save);
  $("#original-link").href = safeURL(
    save.source.download_url || save.source.page_url,
  );
  $("#original-file").value = "";
  const automatic =
    save.distribution.mode === "bundled" ||
    new URL(save.source.download_url || save.source.page_url).hostname ===
      "raw.githubusercontent.com";
  $("#auto-download").hidden = !automatic;
  $("#auto-download").disabled = false;
  $("#auto-download").innerHTML =
    'Download Save <span aria-hidden="true">↓</span>';
  $("#original-step").hidden = automatic;
  setStatus(
    automatic
      ? "Download a verified file, prepared for your setup."
      : "Two quick steps. No software to install.",
  );
  if (!$("#save-dialog").open) $("#save-dialog").showModal();
}

async function finishPreparation(data, save, token, bundled = false) {
  const output = bundled ? data : await prepareSave(save, data);
  if (
    bundled &&
    (output.length !== save.artifact.size_bytes ||
      (await sha256(output)) !== save.artifact.sha256)
  )
    throw new Error("The download failed its file check. Please try again.");
  if (token !== generation || !$("#save-dialog").open) return;
  cleanupDownload();
  downloadURL = URL.createObjectURL(
    new Blob([output], {
      type: save.type === "memories" ? "image/png" : "application/octet-stream",
    }),
  );
  const link = $("#result-download");
  link.href = downloadURL;
  link.download = outputName(save);
  link.hidden = false;
  $("#auto-download").hidden = true;
  $("#original-step").hidden = true;
  setStatus(
    save.type === "cartridge-save"
      ? "Your file is ready for your equipment. Original and output checks passed."
      : "Your save is ready to copy. Original and output checks passed.",
  );
  link.click();
}

async function automaticDownload() {
  const save = currentSave;
  const token = ++generation;
  fetchController?.abort();
  fetchController = new AbortController();
  $("#auto-download").disabled = true;
  setStatus("Getting the original and checking your save…");
  try {
    const bundled = save.distribution.mode === "bundled";
    const url = bundled
      ? `data/${save.artifact.path}`
      : safeURL(save.source.download_url);
    const response = await fetch(url, {
      signal: fetchController.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error("The source could not be downloaded.");
    const data = new Uint8Array(await response.arrayBuffer());
    await finishPreparation(data, save, token, bundled);
  } catch (error) {
    if (token !== generation || error.name === "AbortError") return;
    $("#auto-download").disabled = false;
    if (save.distribution.mode === "external") {
      $("#auto-download").hidden = true;
      $("#original-step").hidden = false;
      setStatus(
        "The source needs a manual download. Get the original below, then select it here.",
      );
    } else setStatus(error.message, true);
  }
}

async function selectedOriginal(event) {
  const file = event.target.files[0];
  if (!file || !currentSave) return;
  const save = currentSave;
  const token = ++generation;
  fetchController?.abort();
  cleanupDownload();
  try {
    if (file.size !== save.source.size_bytes)
      throw new Error(
        "This file does not match the archived original. Use the original linked above, with its filename and contents unchanged.",
      );
    setStatus("Checking the original and preparing your save…");
    await finishPreparation(
      new Uint8Array(await file.arrayBuffer()),
      save,
      token,
    );
  } catch (error) {
    if (token === generation) setStatus(error.message, true);
  } finally {
    event.target.value = "";
  }
}

function closeDialog() {
  $("#save-dialog").close();
}
$("#close-dialog").addEventListener("click", closeDialog);
$("#save-dialog").addEventListener("click", (event) => {
  if (event.target === $("#save-dialog")) {
    const r = event.target.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      closeDialog();
  }
});
$("#save-dialog").addEventListener("close", () => {
  generation += 1;
  fetchController?.abort();
  cleanupDownload();
  lastFocused?.focus();
});
$("#save-details").addEventListener("change", (event) => {
  if (event.target.id === "device-choice" && downloadURL)
    $("#result-download").download = outputName(currentSave);
});
$("#auto-download").addEventListener("click", automaticDownload);
$("#original-file").addEventListener("change", selectedOriginal);
$("#save-grid").addEventListener("click", (event) => {
  const target = event.target.closest("[data-open]");
  if (target) openSave(target.dataset.open);
});
$("#filters").addEventListener("submit", (event) => event.preventDefault());
$("#filters").addEventListener("input", () => {
  if (catalog) render();
});
$("#clear-filters").addEventListener("click", clearFilters);
$("#empty-clear").addEventListener("click", clearFilters);
$("#more-filters").addEventListener("click", () => {
  const expanded = $("#more-filters").getAttribute("aria-expanded") === "true";
  $("#more-filters").setAttribute("aria-expanded", String(!expanded));
  $("#extra-filters").hidden = expanded;
});

try {
  const [catalogResponse, artworkResponse] = await Promise.all([
    fetch("data/catalog.json"),
    fetch("data/game-art.json"),
  ]);
  if (!catalogResponse.ok || !artworkResponse.ok)
    throw new Error("The archive files are unavailable.");
  catalog = await catalogResponse.json();
  artwork = await artworkResponse.json();
  if (catalog.schema_version !== 2 || !Array.isArray(catalog.saves))
    throw new Error("Unsupported catalog version.");
  catalog.saves.sort((a, b) => gameTitle(a).localeCompare(gameTitle(b)));
  const games = [...new Set(catalog.saves.map((save) => save.game))].sort();
  games.forEach((game) =>
    $("#game-filter").add(new Option(gameTitle({ game }), game)),
  );
  catalog.regions.forEach((region) =>
    $("#region-filter").add(
      new Option(region === "NTSC-U" ? "USA · NTSC-U" : region, region),
    ),
  );
  const query = new URLSearchParams(location.search);
  Object.entries(filterInputs).forEach(([key, selector]) => {
    $(selector).value = query.get(key) || "";
  });
  if (["game", "region", "compatibility"].some((key) => query.get(key))) {
    $("#extra-filters").hidden = false;
    $("#more-filters").setAttribute("aria-expanded", "true");
  }
  $("#hero-stats").textContent =
    `${games.length} games / ${catalog.saves.length} saves / ${catalog.regions.map((r) => (r === "NTSC-U" ? "USA" : r)).join(", ")}`;
  render();
} catch {
  $("#save-grid").setAttribute("aria-busy", "false");
  $("#results-count").textContent = "Archive unavailable";
  $("#load-error").hidden = false;
}
