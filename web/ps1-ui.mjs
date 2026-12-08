import { withFileFallback } from "./file-fallback.mjs";
import { renderShelf } from "./storefront.mjs";
import { chooseQueue, ps1QueueOptions } from "./queue-ui.mjs";
import { showSavePreview } from "./preview-ui.mjs";
import { t, translate, translatePage } from "./i18n.mjs";
import { progressBadges, badgesHtml } from "./progress-badges.mjs";
import { testReportUrl } from "./model.mjs";
import { progressTabs } from "./progress-tabs.mjs";
import {
  PS1_PROFILES,
  PS1_REGIONS,
  plannedCards,
  loadCard,
  installable,
  matchesPs1,
  ps1ShareUrl,
} from "./ps1-model.mjs";
import { prepareInstall, installPrepared } from "./ps1-sd.mjs";

const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const $ = (s) => document.querySelector(s);
const base = new URL(".", document.baseURI);
const asset = (path) => new URL(path, base).href;
let collection,
  art,
  busy = false;
let profile = "memcard-pro",
  channel = 8;
try {
  const p = JSON.parse(
    localStorage.getItem("5gensaves-ps1-settings") ||
      localStorage.getItem("a3d-ps1-settings"),
  );
  if (
    p &&
    PS1_PROFILES[p.profile] &&
    Number.isInteger(p.channel) &&
    p.channel >= 1 &&
    p.channel <= 8
  )
    ({ profile, channel } = p);
} catch {}
const icon =
  '<svg class="memcard-pro-icon" viewBox="0 0 48 52" aria-hidden="true" fill="none"><path d="M9 3h30v38l-5 8H14l-5-8V3Z" fill="currentColor" opacity=".18"/><path d="M9 3h30v38l-5 8H14l-5-8V3Z" stroke="currentColor" stroke-width="2"/><rect x="15" y="10" width="18" height="15" rx="2" stroke="currentColor" stroke-width="2"/><path d="M17 33h14M17 38h8M16 49v-5m8 5v-5m8 5v-5" stroke="currentColor" stroke-width="2"/></svg>';

function cover(game, loading = "lazy") {
  return art[game.id]
    ? `<img class="game-cover" data-cover-label="PS1" src="${esc(art[game.id].image_url)}" alt="${esc(game.title)} original box art" loading="${loading}" decoding="async" referrerpolicy="no-referrer">`
    : '<div class="cover-placeholder">PS1</div>';
}
function shareLinks(game) {
  document
    .querySelectorAll("[data-share]")
    .forEach((a) => (a.href = ps1ShareUrl(game)));
}
function settingsHtml() {
  return `<div class="ps1-settings"><label>Device<select data-ps1-profile>${Object.entries(
    PS1_PROFILES,
  )
    .map(
      ([id, p]) =>
        `<option value="${id}"${id === profile ? " selected" : ""}>${p.name}</option>`,
    )
    .join(
      "",
    )}</select></label><label>First channel<select data-ps1-channel>${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}"${i + 1 === channel ? " selected" : ""}>Channel ${i + 1}</option>`).join("")}</select></label><p>Multiple cards for one game use different channels, starting here and wrapping from 8 to 1.</p></div>`;
}
function bindSettings(render) {
  document
    .querySelectorAll("[data-ps1-profile], [data-ps1-channel]")
    .forEach((el) =>
      el.addEventListener("change", () => {
        profile = $("[data-ps1-profile]").value;
        channel = Number($("[data-ps1-channel]").value);
        try {
          localStorage.setItem(
            "5gensaves-ps1-settings",
            JSON.stringify({ profile, channel }),
          );
        } catch {}
        render();
      }),
    );
}
function ensureDialog() {
  if ($("#ps1-dialog")) return $("#ps1-dialog");
  const dialog = document.createElement("dialog");
  dialog.id = "ps1-dialog";
  dialog.setAttribute("aria-labelledby", "ps1-dialog-title");
  document.body.append(dialog);
  return dialog;
}
function dialogContent(title, body) {
  // A queued close event from the chooser must not cancel the next operation.
  const previous = $("#ps1-dialog");
  if (previous) {
    previous.close();
    previous.remove();
  }
  const dialog = ensureDialog();
  dialog.innerHTML = `<div class="dialog-header"><h2 id="ps1-dialog-title">${esc(title)}</h2><button class="close-button" data-ps1-close type="button" aria-label="Close">×</button></div>${body}`;
  dialog.querySelector("[data-ps1-close]").onclick = () => dialog.close();
  translatePage(dialog);
  if (!dialog.open) dialog.showModal();
  return dialog;
}
function status(text) {
  const node = $("#ps1-operation-status");
  if (node) node.textContent = translate(text);
}
function setBusy(value) {
  busy = value;
  document
    .querySelectorAll(".ps1-action")
    .forEach(
      (button) =>
        (button.disabled = value || button.dataset.enabled === "false"),
    );
  document
    .querySelectorAll("[data-ps1-profile], [data-ps1-channel]")
    .forEach((el) => (el.disabled = value));
}
function downloadBlob(bytes, name, type = "application/zip") {
  const url = URL.createObjectURL(new Blob([bytes], { type })),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function operation(title, work) {
  if (busy) return;
  setBusy(true);
  const abort = new AbortController();
  const dialog = dialogContent(
    title,
    '<p id="ps1-operation-status" role="status">Preparing your cards…</p><div id="ps1-operation-details"></div>',
  );
  const cancel = () => abort.abort();
  dialog.addEventListener("close", cancel);
  dialog.addEventListener("cancel", cancel);
  try {
    await work(abort.signal);
  } catch (error) {
    abort.abort();
    status(
      error.name === "AbortError"
        ? "Cancelled. Completed cards and any backups are kept."
        : `${error.message}${error.partial ? ` ${error.partial.copied} copied; ${error.partial.backups} backups kept in ${error.partial.backup_folder}.` : ""}`,
    );
  } finally {
    dialog.removeEventListener("close", cancel);
    dialog.removeEventListener("cancel", cancel);
    setBusy(false);
  }
}
async function zipInWorker(files, notes, signal) {
  return new Promise((resolve, reject) => {
    const version = new URL(document.querySelector('script[src*="app.js"]').src)
      .search;
    const worker = new Worker(asset("ps1-zip-worker.js") + version);
    const stop = () => {
      worker.terminate();
      reject(new DOMException("Cancelled", "AbortError"));
    };
    signal.addEventListener("abort", stop, { once: true });
    worker.onmessage = ({ data }) => {
      signal.removeEventListener("abort", stop);
      worker.terminate();
      data.error ? reject(new Error(data.error)) : resolve(data.bytes);
    };
    worker.onerror = () => {
      signal.removeEventListener("abort", stop);
      worker.terminate();
      reject(new Error("The ZIP could not be prepared. Please retry."));
    };
    const payload = files.map(({ path, bytes }) => ({
      path,
      bytes: bytes.slice().buffer,
    }));
    worker.postMessage(
      { files: payload, notes },
      payload.map((p) => p.bytes),
    );
  });
}
function packageNotes(plan, selectedProfile, firstChannel) {
  const warnings = plan.filter((p) => !installable(p.save));
  return `5GenSaves — PlayStation\nDevice: ${PS1_PROFILES[selectedProfile].name}\nFirst channel: ${firstChannel}\n\nTurn the console off and back up your MemCard PRO SD card. Extract this ZIP to that SD card root, keeping folders. Multiple variants use distinct channels; open the channel shown on your MemCard PRO. xStation can select the matching GameID when running supported firmware. Region and detected GameID must match; use the card buttons/web UI to select another channel. PRO uses MemoryCards; PRO2 uses PS1. Put these PS1 MCDs in the PS1 directory on PRO2, never in its PS2 directory.\n\nOriginal MCD bytes are unchanged and SHA-256 verified. Progress descriptions are source claims; restoration has not been hardware-tested by this archive.\n\n${warnings.length} cards have source warnings or are empty. The SD installer skips these cards. Check them before manual installation:\n${warnings.map((p) => `${p.path}: ${p.save.compatibility.status}; ${p.save.inspection.warnings.join("; ")}`).join("\n")}\n\nSources and authors:\n${plan.map((p) => `${p.path}\nAuthor: ${p.save.author}\nSource: ${p.save.source.page_url}\nDescription: ${p.save.description}\n`).join("\n")}`;
}
function runZip(saves, name) {
  const selectedProfile = profile,
    firstChannel = channel,
    plan = plannedCards(saves, selectedProfile, firstChannel);
  return operation("Download your PlayStation cards", async (signal) => {
    const files = await loadPlan(plan, signal);
    status("All cards checked. Creating your ZIP…");
    const zip = await zipInWorker(
      files,
      packageNotes(plan, selectedProfile, firstChannel),
      signal,
    );
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    downloadBlob(
      zip,
      `${name}-${selectedProfile}-${plan.length === 1 ? "channel-" + plan[0].channel : "from-channel-" + firstChannel}.zip`,
    );
    status(
      `Ready. ${plan.length} cards downloaded for ${PS1_PROFILES[selectedProfile].name}. Open the ZIP and keep its folders when copying to your SD card.`,
    );
  });
}
async function loadPlan(plan, signal) {
  const files = new Array(plan.length);
  let next = 0,
    completed = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, plan.length) }, async () => {
      while (next < plan.length) {
        if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
        const index = next++;
        const bytes = await loadCard(plan[index].save, { signal });
        if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
        files[index] = { path: plan[index].path, bytes };
        status(`Checking card ${++completed} of ${plan.length}…`);
      }
    }),
  );
  return files;
}
function conflictChoice(prepared, signal) {
  return new Promise((resolve) => {
    const node = $("#ps1-operation-details");
    status(
      `${prepared.conflicts.length} channels already contain different cards.`,
    );
    node.innerHTML = `<p>Choose whether to keep them or replace them. Every replaced file will first receive a verified backup on this SD card.</p><ul class="conflict-list">${prepared.conflicts.map((p) => `<li>${esc(p.path)}</li>`).join("")}</ul><div class="dialog-actions"><button class="button button-dark" data-conflict="skip">Keep existing cards</button><button class="button device-memcard-pro" data-conflict="replace">Back up &amp; replace ${prepared.conflicts.length} cards</button></div>`;
    translatePage(node);
    const cancel = () => resolve(null);
    signal.addEventListener("abort", cancel, { once: true });
    node.querySelectorAll("[data-conflict]").forEach(
      (button) =>
        (button.onclick = () => {
          signal.removeEventListener("abort", cancel);
          const result = button.dataset.conflict;
          node.replaceChildren();
          resolve(result);
        }),
    );
  });
}
function runInstall(saves) {
  if (busy || !window.showDirectoryPicker) return;
  const allPlan = plannedCards(saves, profile, channel),
    plan = allPlan.filter((p) => installable(p.save));
  if (!plan.length) return;
  // Invoke the native picker in the original click gesture, before any fetch.
  const rootTask = window.showDirectoryPicker({
    mode: "readwrite",
    id: "5gensaves-ps1",
  });
  return operation("Install to SD Card", async (signal) => {
    const root = await rootTask;
    if (plan.length > 8) await loadPlan(plan, signal);
    const prepared = await prepareInstall(
      root,
      plan,
      (save) => plan.length > 8 ? loadCard(save, { signal }) : withFileFallback(
        (file) => loadCard(save, { signal, file }), $("#ps1-operation-details"), signal,
      ),
      (n, total) => status(`Checking card ${n} of ${total} before writing…`),
    );
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    const policy = prepared.conflicts.length
      ? await conflictChoice(prepared, signal)
      : "skip";
    if (!policy) return;
    const result = await installPrepared(prepared, {
      policy,
      confirmed: policy === "replace",
      signal,
      onProgress: (n, total) =>
        status(`Writing and verifying card ${n} of ${total}…`),
    });
    status(
      `Finished: ${result.copied} installed, ${result.skipped} kept, ${allPlan.length - plan.length} empty or unreviewed cards skipped.${result.backups ? ` ${result.backups} backups are in ${result.backup_folder}.` : ""}`,
    );
  });
}
function collectionChoice(saves, name) {
  const ready = saves.filter(installable),
    unready = saves.length - ready.length;
  if (!unready) return runZip(saves, name);
  const dialog = dialogContent(
    "Choose your collection",
    `<p>${saves.length} original cards are available. ${unready} are empty or have source-format warnings; they are included in the complete archive with a report, but skipped by the SD installer.</p><div class="dialog-actions"><button class="button button-dark" data-collection="ready">Download ${ready.length} ready cards</button><button class="button device-memcard-pro" data-collection="all">Download all ${saves.length} originals</button></div>`,
  );
  dialog.querySelectorAll("[data-collection]").forEach(
    (button) =>
      (button.onclick = () => {
        const list = button.dataset.collection === "all" ? saves : ready;
        dialog.close();
        runZip(list, name);
      }),
  );
}
function installationHelp(save, item) {
  const dialog = dialogContent(
    PS1_PROFILES[profile].name,
    `<p>${save.compatibility.status === "format-validated" ? "Format checked; console restoration not yet tested." : save.compatibility.status === "empty" ? "This original card is empty. It contains no active saves." : "This original card needs review before manual installation. Automatic SD installation is disabled."}</p><ol class="installation-steps"><li>Turn off the console and back up your MemCard PRO SD card (not xStation’s game SD).</li><li>Extract the ZIP to the SD card root, keeping its ${esc(PS1_PROFILES[profile].directory)} folder.</li><li>Use the matching regional game. Select channel ${item.channel} on your card; xStation can select the GameID automatically with supported firmware.</li><li>Keep existing channels if you need their progress. The SD installer asks before replacing anything and verifies its backups.</li></ol><p>Destination: <code>${esc(item.path)}</code>. GameIDs can differ from the filenames stored inside a save; the original MCD data is preserved.</p><div class="dialog-actions"><button class="button device-memcard-pro" data-help-zip>${icon}<span>Download ZIP</span></button><button class="text-button" data-help-mcd>Download MCD only</button></div>`,
  );
  dialog.querySelector("[data-help-zip]").onclick = () => {
    dialog.close();
    runZip([save], save.id);
  };
  dialog.querySelector("[data-help-mcd]").onclick = () => {
    dialog.close();
    operation("Download original card", async (signal) => {
      downloadBlob(
        await loadCard(save, { signal }),
        item.filename,
        "application/octet-stream",
      );
      status(
        "Original MCD checked and downloaded. Use the destination shown in How to install.",
      );
    });
  };
}

export function initPlayStation(data, artwork) {
  collection = data;
  art = artwork;
  document.body.dataset.platform = "playstation";
}
export function browsePlayStation() {
  const tools = document.createElement("details");
  tools.className = "shelf-collection";
  tools.innerHTML = `<summary>${translate("PlayStation collection & device settings")}</summary><section class="ps1-collection-tools">${settingsHtml()}<div class="ps1-collection-actions"><button type="button" class="button device-memcard-pro ps1-action" data-enabled="true" id="download-ps1-collection">${icon}<span>${translate("Download collection")}</span></button><button type="button" class="text-button ps1-action" data-enabled="${Boolean(window.showDirectoryPicker)}" id="install-ps1-collection"${window.showDirectoryPicker ? "" : " disabled"}>${translate("Install collection to SD Card")}</button></div></section>`;
  $("#platform-tools").append(tools);
  const byId = new Map(collection.saves.map((save) => [save.id, save]));
  const readyGames = new Set(collection.saves.filter(installable).map((save) => save.game_id));
  shareLinks();
  renderShelf({
    platform: "playstation", games: [...collection.games].sort((a, b) => a.title.localeCompare(b.title)),
    regions: Object.entries(PS1_REGIONS), readyCount: readyGames.size,
    chips: [{ id: "memcard-pro", label: "MemCard PRO", count: collection.saves.filter(installable).length }],
    matches: (game, filters) => matchesPs1(collection, game, { ...filters, ready: false }) && (!(filters.ready || filters.device) || readyGames.has(game.id)),
    queueOptions: (game) => ps1QueueOptions(game.save_ids.map((id) => byId.get(id)), profile, channel),
    gameCard: (game) => `<a class="game-card ps1-game-row" href="${asset(`games/${game.id}/`)}" data-game-id="${esc(game.id)}"><div class="game-art">${cover(game)}</div><div class="game-card-copy"><h3 data-source-text>${esc(game.title)}</h3><div class="game-card-meta"><span class="region-tag">${esc(game.regions.map((r) => PS1_REGIONS[r]).join(" / "))}</span></div><span class="type-count type-memcard-pro"><b>${game.save_ids.length}</b> MCD</span></div></a>`,
  });
  $("#download-ps1-collection").onclick = () => collectionChoice(collection.saves, "PlayStation-collection");
  $("#install-ps1-collection").onclick = () => runInstall(collection.saves);
  bindSettings(() => {});
  translatePage(tools);
}
export function playStationGame(id) {
  const game = collection.games.find((g) => g.id === id);
  if (!game) throw new Error("Unknown PlayStation game.");
  const saves = collection.saves.filter((s) => game.save_ids.includes(s.id));
  function render() {
    const plan = plannedCards(saves, profile, channel),
      byId = new Map(plan.map((p) => [p.save.id, p]));
    $("#game-content").innerHTML =
      `<a class="text-link back-link" href="./?platform=playstation">← PlayStation games</a><section class="game-intro"><div class="game-page-art ps1-page-art">${cover(game, "eager")}</div><div><p class="eyebrow">PlayStation · ${game.regions.map((r) => PS1_REGIONS[r]).join(" / ")}</p><h1>${esc(game.title)}</h1><p>Choose your progress. Each download is one original memory card.</p><a class="button button-dark" data-share href="${esc(ps1ShareUrl(game))}">Share Your Memory <span class="arrow-icon" aria-hidden="true"></span></a></div></section>${settingsHtml()}<section aria-labelledby="progress-title"><div class="section-heading progress-heading"><h2 id="progress-title">Choose your card.</h2><span>${saves.length} ${saves.length === 1 ? "card" : "cards"}</span></div><div class="progress-list">${saves
        .map((save, i) => {
          const p = byId.get(save.id),
            ready = installable(save);
          return `<article class="progress-card" data-save-id="${save.id}"><div class="progress-copy"><p class="save-medium">PlayStation memory card · Channel ${p.channel}</p><h3>${save.inspection.empty ? "Empty card" : `Card ${i + 1}`}${save.compatibility.status === "source-warning" ? '<span class="source-warning">Needs review</span>' : ""}</h3>${badgesHtml(progressBadges(save))}<p class="ps1-description">${save.description_scope === "game" && game.save_ids.length > 1 && !save.inspection.empty ? '<span class="description-scope">Collection notes:</span> ' : ""}${esc(save.description)}</p><p class="save-credit">Shared by ${esc(save.author)} · Console restore not yet tested</p></div><div class="ps1-downloads"><button type="button" class="button device-memcard-pro ps1-action" data-zip="${save.id}" data-enabled="true">${icon}<span>${PS1_PROFILES[profile].name}</span></button><button type="button" class="button button-outline ps1-action" data-sd="${save.id}" data-enabled="${ready && Boolean(window.showDirectoryPicker)}"${ready && window.showDirectoryPicker ? "" : " disabled"}>Install to SD Card</button><button type="button" class="text-button" data-ps1-help="${save.id}">How to install</button><button type="button" class="text-button" data-mcd-preview="${save.id}">${t("preview")}</button>${ready ? `<button type="button" class="text-button" data-ps1-queue="${save.id}">${t("queueAdd")}</button>` : ""}</div>${!ready ? `<p class="availability-note">${save.inspection.empty ? "This is an empty original card, not a progress save." : "Source-format warnings: download for manual review; automatic installation is disabled."}</p>` : !window.showDirectoryPicker ? '<p class="availability-note">For direct SD installation, use Chrome or Edge. You can download the ZIP in this browser.</p>' : ""}${!save.inspection.empty ? `<a class="report-save-link text-link" href="${esc(testReportUrl(save, game))}">Tested this save? Add progress details <span aria-hidden="true" class="arrow-icon"></span></a>` : ""}<details class="save-advanced"><summary>About this card</summary><p>${esc(save.compatibility.notes)}</p><p>GameID ${esc(save.game_ids.join(", "))} · ${save.inspection.used_blocks} of 15 blocks used. ${save.description_scope === "source-order" ? "Description follows upstream README card order." : save.description_scope === "game" ? "These source notes describe the game collection, not an individually mapped save slot." : ""}</p>${save.inspection.warnings.length ? `<p>${esc(save.inspection.warnings.join("; "))}</p>` : ""}<a href="${esc(save.source.page_url)}" target="_blank" rel="noopener noreferrer">Original card &amp; source</a>${save.source.readme_urls.map((u) => ` · <a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Author notes</a>`).join("")}</details></article>`;
        })
        .join(
          "",
        )}</div></section>${saves.length > 1 ? '<button type="button" class="button device-memcard-pro ps1-action" data-enabled="true" id="download-ps1-game">Download all cards for this game</button>' : ""}<details class="save-advanced"><summary>Original game notes &amp; credits</summary>${game.source_notes.map((n) => `<p class="ps1-source-notes">${esc(n.text)}</p>`).join("") || "<p>No description or author notes were supplied for this game.</p>"}</details>`;
    $("#game-content").setAttribute("aria-busy", "false");
    shareLinks(game);
    progressTabs(
      $("#game-content"),
      saves.map((s, i) =>
        s.inspection.empty ? `Empty card #${i + 1}` : `Card ${i + 1}`,
      ),
    );
    translatePage($("#game-content"));
    document.querySelectorAll("[data-mcd-preview]").forEach((button) => {
      const save = saves.find((item) => item.id === button.dataset.mcdPreview);
      button.onclick = () => showSavePreview("mcd", (options) => loadCard(save, options));
    });
    document.querySelectorAll("[data-ps1-queue]").forEach((button) => {
      const save = saves.find((item) => item.id === button.dataset.ps1Queue);
      button.onclick = () => chooseQueue(game.title, ps1QueueOptions([save], profile, channel));
    });
    bindSettings(render);
    document
      .querySelectorAll("[data-zip]")
      .forEach(
        (b) =>
          (b.onclick = () =>
            runZip([saves.find((s) => s.id === b.dataset.zip)], game.id)),
      );
    document
      .querySelectorAll("[data-sd]")
      .forEach(
        (b) =>
          (b.onclick = () =>
            runInstall([saves.find((s) => s.id === b.dataset.sd)])),
      );
    document.querySelectorAll("[data-ps1-help]").forEach(
      (b) =>
        (b.onclick = () =>
          installationHelp(
            saves.find((s) => s.id === b.dataset.ps1Help),
            byId.get(b.dataset.ps1Help),
          )),
    );
    if ($("#download-ps1-game"))
      $("#download-ps1-game").onclick = () => collectionChoice(saves, game.id);
  }
  render();
}
