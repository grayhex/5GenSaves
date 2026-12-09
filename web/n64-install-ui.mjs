import { withFileFallback } from "./file-fallback.mjs";
import { t, translate, translatePage } from "./i18n.mjs";
import { DEVICE_NAMES } from "./model.mjs";
import { loadN64Download, findRoms, n64Destination } from "./n64-sd.mjs";
import { prepareFiles, installPrepared } from "./sd-files.mjs";
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function openN64Install(save, targets, base) {
  if (!window.showDirectoryPicker) return;
  document.querySelector("#n64-sd-dialog")?.remove();
  const dialog = document.createElement("dialog");
  dialog.id = "n64-sd-dialog";
  dialog.setAttribute("aria-labelledby", "n64-sd-title");
  dialog.innerHTML = `<div class="dialog-header"><h2 id="n64-sd-title">Install to SD Card</h2><button type="button" class="close-button" aria-label="Close">×</button></div><p>Turn off your console and select the SD card root. Existing saves are kept unless you confirm a replacement; each replacement receives a verified backup first.</p><label class="sd-field">Device<select id="n64-sd-device">${targets.map((d) => `<option value="${d.device}">${DEVICE_NAMES[d.device]}</option>`).join("")}</select></label><p>${save.type === "controller-pak" ? "This replaces a whole Controller Pak, including all its notes. Flashcarts still require restoring it to a physical Pak from their menu." : "Use the matching NTSC-U game and cartridge revision."}</p><div id="n64-sd-controls"><button class="button button-dark" id="n64-choose-root">Choose SD Card</button></div><p id="n64-sd-status" role="status"></p><div id="n64-sd-conflicts"></div>`;
  document.body.append(dialog);
  translatePage(dialog);
  dialog.showModal();
  const abort = new AbortController();
  dialog.addEventListener("close", () => abort.abort());
  dialog.querySelector(".close-button").onclick = () => dialog.close();
  const status = (text) =>
    (dialog.querySelector("#n64-sd-status").textContent = translate(text));
  const controls = dialog.querySelector("#n64-sd-controls"),
    select = dialog.querySelector("#n64-sd-device");
  const failed = (error) =>
    status(
      error.name === "AbortError"
        ? t("queueCancelled")
        : `${error.message}${error.partial ? ` ${error.partial.copied} copied; backups: ${error.partial.backup_folder}.` : ""}`,
    );
  let working = false;
  const chooseRoot = async () => {
    const chooseButton = dialog.querySelector("#n64-choose-root");
    chooseButton.disabled = true;
    const task = window.showDirectoryPicker({
      mode: "readwrite",
      id: "5gensaves-n64",
    });
    select.disabled = true;
    const d = targets.find((d) => d.device === select.value);
    try {
      const root = await task;
      status("Checking your SD card…");
      const cartridge = save.type === "cartridge-save";
      const roms = cartridge ? await findRoms(root) : [];
      if (cartridge && !roms.length)
        throw new Error(
          "No N64 game files found on this SD card. Copy your matching game first, or use the ZIP download.",
        );
      const exact = roms.filter(
        (r) => r.basename.toLowerCase() === d.rom_basename?.toLowerCase(),
      );
      const initial = exact.length === 1 ? exact[0].path : "";
      controls.innerHTML = `${cartridge ? `<label class="sd-field">Your matching NTSC-U game<select id="n64-sd-rom"><option value="">Choose your game…</option>${roms.map((r) => `<option value="${esc(r.path)}"${r.path === initial ? " selected" : ""}>${esc(r.path)}</option>`).join("")}</select></label><small>Only filenames are read. Game files stay on your SD card.</small>` : ""}${d.device === "summercart64" && cartridge ? '<label class="sd-check"><input type="checkbox" id="n64-use-saves" checked> Use Saves Folder (menu default)</label>' : ""}${d.device === "everdrive64" ? '<label class="sd-check"><input type="checkbox" id="n64-legacy-ed"> Older menu using ED64/save</label>' : ""}<p class="sd-destination" id="n64-sd-destination"></p><button class="button button-dark" id="n64-write-save">Install save</button> <button type="button" class="text-button" id="n64-choose-root">Choose another SD Card</button>`;
      translatePage(controls);
      dialog.querySelector("#n64-choose-root").onclick = chooseRoot;
      const options = () => ({
        rom: roms.find(
          (r) => r.path === dialog.querySelector("#n64-sd-rom")?.value,
        ),
        useSavesFolder: dialog.querySelector("#n64-use-saves")?.checked ?? true,
        legacyEverDrive:
          dialog.querySelector("#n64-legacy-ed")?.checked ?? false,
      });
      let destination;
      async function preview() {
        try {
          destination = await n64Destination(root, save, d, options());
          dialog.querySelector("#n64-sd-destination").textContent =
            `Destination: ${destination}`;
          dialog.querySelector("#n64-write-save").disabled = working;
          status("Ready to check and copy your save.");
        } catch (e) {
          destination = null;
          dialog.querySelector("#n64-write-save").disabled = true;
          status(e.message);
        }
      }
      controls.addEventListener("change", preview);
      await preview();
      dialog.querySelector("#n64-write-save").onclick = async () => {
        if (working) return;
        working = true;
        const button = dialog.querySelector("#n64-write-save");
        controls
          .querySelectorAll("input,select,button")
          .forEach((el) => (el.disabled = true));
        try {
          status("Downloading and checking your save…");
          const payload = await withFileFallback(
            (file) => loadN64Download(save, d, base, { signal: abort.signal, file }),
            dialog.querySelector("#n64-sd-conflicts"), abort.signal,
          );
          const path = await n64Destination(root, save, d, options());
          const prepared = await prepareFiles(root, [{ path, ...payload }]);
          if (abort.signal.aborted)
            throw new DOMException("Cancelled", "AbortError");
          let policy = "skip";
          if (prepared.conflicts.length) {
            const node = dialog.querySelector("#n64-sd-conflicts");
            status("This destination already contains a different save.");
            node.innerHTML = `<p class="sd-destination">${esc(path)}</p><div class="dialog-actions"><button class="button button-outline" data-n64-conflict="skip">Keep existing save</button><button class="button button-dark" data-n64-conflict="replace">Back up &amp; replace</button></div>`;
            translatePage(node);
            policy = await new Promise((resolve) => {
              const stop = () => resolve(null);
              abort.signal.addEventListener("abort", stop, { once: true });
              node.querySelectorAll("[data-n64-conflict]").forEach(
                (b) =>
                  (b.onclick = () => {
                    abort.signal.removeEventListener("abort", stop);
                    resolve(b.dataset.n64Conflict);
                  }),
              );
            });
            node.replaceChildren();
            if (!policy) return;
          }
          status("Copying and verifying your save…");
          const result = await installPrepared(prepared, {
            policy,
            confirmed: policy === "replace",
            signal: abort.signal,
          });
          status(
            `${result.copied ? "Installed and read-back verified." : "Existing save kept. Nothing was replaced."}${result.backups ? ` Backup: ${result.backup_folder}.` : ""}${save.type === "controller-pak" && ["summercart64", "everdrive64"].includes(d.device) ? " Next, use your flashcart menu to restore this file to a physical Controller Pak." : ""}`,
          );
        } catch (error) {
          failed(error);
        } finally {
          working = false;
          controls
            .querySelectorAll("input,select,button")
            .forEach((el) => (el.disabled = false));
          button.disabled = !destination;
        }
      };
    } catch (error) {
      failed(error);
      select.disabled = false;
      chooseButton.disabled = false;
    }
  };
  dialog.querySelector("#n64-choose-root").onclick = chooseRoot;
}
