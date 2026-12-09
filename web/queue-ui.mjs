import { prepareBatch } from "./batch-sd.mjs";
import { withFileFallback } from "./file-fallback.mjs";
import { t, translate } from "./i18n.mjs";
import {
  DEVICE_NAMES,
  gameTitle,
  mediumLabel,
  progressTitle,
  readyDownloads,
} from "./model.mjs";
import { numberedProgress } from "./progress-tabs.mjs";
import { installable, PS1_PROFILES } from "./ps1-model.mjs";
import { createSdQueue, installPrepared } from "./sd-files.mjs";
import { $, element, getPreference, setPreference } from "./ui.mjs";

const deviceNames = {
  ...DEVICE_NAMES,
  ...Object.fromEntries(
    Object.entries(PS1_PROFILES).map(([id, profile]) => [id, profile.name]),
  ),
};
const data = new Map();
const keyFor = ({ device, saveId }) => `${device}/${saveId}`;
const base = () => new URL(".", document.baseURI);
let initial;
try {
  initial = JSON.parse(getPreference("sd-queue"));
} catch {}
const queue = createSdQueue(initial, (entries) => {
  setPreference("sd-queue", JSON.stringify(entries));
  refreshQueue();
});
export const addToQueue = queue.addToQueue;

export function indexQueueCatalog(platform, payload) {
  const catalog = platform === "playstation" ? payload.playstation : payload;
  data.set(
    platform,
    Promise.resolve(new Map(catalog.saves.map((save) => [save.id, save]))),
  );
}
async function resolveEntry(item) {
  const isPs1 = Object.hasOwn(PS1_PROFILES, item.device);
  const platform = isPs1 ? "playstation" : "nintendo-64";
  if (!data.has(platform)) {
    data.set(
      platform,
      fetch(new URL(`data/browse-${platform}.json`, base()))
        .then(async (response) => {
          if (!response.ok) throw new Error(t("retryLoad"));
          const payload = await response.json();
          return new Map(
            (isPs1 ? payload.playstation.saves : payload.saves).map((save) => [
              save.id,
              save,
            ]),
          );
        })
        .catch((error) => {
          data.delete(platform);
          throw error;
        }),
    );
  }
  const save = (await data.get(platform)).get(item.saveId);
  return {
    ...item,
    save,
    key: keyFor(item),
    title: save ? save.identity?.title || gameTitle(save) : item.saveId,
  };
}
function refreshQueue() {
  const n = queue.entries().length;
  const button = $("[data-open-queue]");
  if (button) {
    $("[data-queue-count]", button).textContent = t("queueCount", { n });
    button.classList.toggle("has-items", n > 0);
  }
  const dock = $(".queue-dock");
  if (!dock) return;
  dock.hidden = !n;
  $(".queue-summary", dock).textContent = t("queueSelected", { n });
  document.body.classList.toggle("has-sd-queue", n > 0);
}
function action(label, primary = false) {
  return element("button", label, {
    type: "button",
    class: `button ${primary ? "button-dark" : "button-outline"}`,
  });
}
function makeDialog(title) {
  $("#queue-dialog")?.close();
  const dialog = element("dialog", null, {
    id: "queue-dialog",
    "aria-labelledby": "queue-title",
  });
  const header = element("div", null, { class: "dialog-header" });
  const close = element("button", "×", {
    class: "close-button",
    "aria-label": t("close"),
    type: "button",
  });
  const heading = element("h2", title, { id: "queue-title" });
  header.append(heading, close);
  dialog.append(header);
  const abort = new AbortController();
  dialog.addEventListener("close", () => {
    abort.abort();
    dialog.remove();
  });
  close.onclick = () => dialog.close();
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, signal: abort.signal };
}
export function n64QueueOptions(saves, preferred) {
  const titles = numberedProgress(saves, progressTitle);
  return saves.flatMap((save, index) =>
    readyDownloads(save)
      .filter((d) => !preferred || preferred === d.device)
      .map((d) => ({
        saveId: save.id,
        device: d.device,
        label: `${translate(titles[index])} · ${translate(mediumLabel(save))} · ${deviceNames[d.device]}`,
        url:
          d.delivery === "external"
            ? d.url
            : new URL(`data/${d.path}`, base()).href,
      })),
  );
}
export function ps1QueueOptions(saves, profile, channel) {
  return saves.filter(installable).map((save) => ({
    saveId: save.id,
    device: profile,
    channel,
    label: `${t("slot", { n: save.ordinal + 1 })} · ${deviceNames[profile]}`,
    url: save.source.url,
  }));
}
export function chooseQueue(title, options) {
  if (!options.length) return;
  const { dialog } = makeDialog(t("queueAddTitle", { game: title }));
  const select = element("select", null, { "aria-label": t("catalog") });
  options.forEach((item, i) => select.add(new Option(item.label, i)));
  dialog.append(select);
  const add = action(t("add"), true);
  const direct = element("a", t("sourceDownload"), {
    target: "_blank",
    rel: "noopener noreferrer",
  });
  const status = element("p", "", { role: "status" });
  const buttons = element("div", null, { class: "dialog-actions" });
  buttons.append(add, direct);
  dialog.append(buttons, status);
  select.onchange = () => {
    direct.href = options[Number(select.value)].url;
  };
  select.onchange();
  add.onclick = () => {
    const item = options[Number(select.value)];
    if (addToQueue(item.saveId, item.device, item)) {
      dialog.close();
      $(".queue-announcement").textContent = t("queueAdded");
    } else status.textContent = t("queueDuplicate");
  };
}

function requestRom(mount, item, roms, signal) {
  if (!roms.length) return null;
  return new Promise((resolve) => {
    const row = element("div", null, { class: "queue-rom-choice" });
    const select = element("select", null, {
      "aria-label": t("chooseRom", { game: item.title }),
    });
    select.add(new Option(t("chooseGame"), ""));
    roms.forEach(({ path }, i) => select.add(new Option(path, String(i))));
    const skip = action(t("skip"));
    const add = action(t("add"), true);
    add.disabled = true;
    select.onchange = () => {
      add.disabled = select.value === "";
    };
    row.append(
      element("p", t("chooseRom", { game: item.title })),
      select,
      element("p", t("romNamesOnly")),
      add,
      skip,
    );
    mount.replaceChildren(row);
    function finish(result) {
      signal.removeEventListener("abort", stop);
      row.remove();
      resolve(result);
    }
    function stop() {
      finish(null);
    }
    signal.addEventListener("abort", stop, { once: true });
    skip.onclick = stop;
    add.onclick = () => finish(roms[Number(select.value)]);
    select.focus();
  });
}
function checkOption(label, checked = false) {
  const wrapper = element("label", null, { class: "sd-check" });
  const input = element("input", null, { type: "checkbox" });
  input.checked = checked;
  wrapper.append(input, ` ${label}`);
  return { wrapper, input };
}
function showReport(mount, plan, result) {
  const errors = [...plan.errors, ...result.errors];
  mount.replaceChildren(
    element(
      "p",
      t("queueReport", {
        ...result,
        skipped: result.skipped + plan.skipped.length,
        errors: errors.length,
      }),
      { role: "status" },
    ),
  );
  if (result.backups)
    mount.append(
      element("p", t("backupFolder", { path: result.backup_folder })),
    );
  const issues = [...plan.skipped, ...errors];
  if (issues.length) {
    const list = element("ul");
    for (const item of issues)
      list.append(
        element("li", `${item.title || item.path}: ${translate(item.message)}`),
      );
    mount.append(list);
  }
}
export function openQueue(pickNow = false) {
  const { dialog, signal } = makeDialog(t("queueTitle"));
  const list = element("ul", null, { class: "queue-list" });
  const install = action(`${t("installSD")} →`, true);
  const status = element("p", "", { role: "status" });
  const choices = element("div");
  const work = element("div");
  const hasPicker = Boolean(window.showDirectoryPicker);
  const settings = element("details", null, { class: "queue-settings" });
  const sc = checkOption(t("savesFolder"), true),
    ed = checkOption(t("legacyEverDrive"));
  settings.append(
    element("summary", translate("Flashcart settings")),
    sc.wrapper,
    ed.wrapper,
  );
  const intro = element("p", t(hasPicker ? "queuePrepare" : "queueBrowser"));
  dialog.append(intro, list, settings, install, status, choices, work);
  let running = false;
  function render() {
    const items = queue.entries();
    install.disabled = !hasPicker || !items.length || running;
    settings.hidden = !items.some((item) =>
      ["summercart64", "everdrive64"].includes(item.device),
    );
    list.replaceChildren();
    if (!items.length) list.append(element("li", t("queueEmpty")));
    for (const item of items) {
      const row = element("li"),
        label = element("span", deviceNames[item.device] || item.device);
      const remove = element("button", t("remove"), {
        class: "text-button",
        type: "button",
      });
      remove.disabled = running;
      remove.onclick = () => {
        queue.remove(item.saveId, item.device);
        render();
      };
      resolveEntry(item)
        .then(({ title, save }) => {
          const description =
            save &&
            (Object.hasOwn(PS1_PROFILES, item.device)
              ? t("slot", { n: save.ordinal + 1 })
              : translate(progressTitle(save)));
          label.textContent = [title, description, deviceNames[item.device]]
            .filter(Boolean)
            .join(" · ");
        })
        .catch(() => {
          label.textContent = t("queueUnavailable");
        });
      row.append(label, remove);
      list.append(row);
    }
  }
  function finish() {
    running = false;
    sc.input.disabled = ed.input.disabled = false;
    choices.replaceChildren();
    render();
  }
  install.onclick = async () => {
    if (running || install.disabled) return;
    running = true;
    const entries = queue.entries();
    sc.input.disabled = ed.input.disabled = true;
    render();
    work.replaceChildren();
    try {
      // Keep the single picker call in the button's user-activation task.
      const root = await window.showDirectoryPicker({
        mode: "readwrite",
        id: "5gensaves-batch",
      });
      status.textContent = t("queueChecking");
      const selections = await Promise.all(
        entries.map((item) =>
          resolveEntry(item).catch(() => ({
            ...item,
            title: item.saveId,
            key: keyFor(item),
          })),
        ),
      );
      const plan = await prepareBatch(root, selections, {
        base: base(),
        signal,
        options: {
          useSavesFolder: sc.input.checked,
          legacyEverDrive: ed.input.checked,
        },
        chooseRom: (item, roms) => requestRom(choices, item, roms, signal),
        load: (loader) => withFileFallback(loader, choices, signal),
      });
      if (!plan.entries.length) {
        status.textContent = "";
        showReport(work, plan, {
          copied: 0,
          skipped: 0,
          backups: 0,
          errors: [],
        });
        finish();
        return;
      }
      status.textContent = t(
        plan.conflicts.length ? "queueConflict" : "queuePaths",
      );
      const paths = element("ul", null, { class: "queue-list queue-paths" });
      for (const item of plan.entries) paths.append(element("li", item.path));
      const controls = element("div", null, { class: "dialog-actions" });
      const keep = action(
        t(plan.conflicts.length ? "queueKeep" : "queueWrite"),
        true,
      );
      controls.append(keep);
      if (plan.conflicts.length) {
        const replace = action(t("queueReplace"));
        replace.onclick = () => write("replace");
        controls.append(replace);
      }
      controls.append(action(t("close")));
      controls.lastElementChild.onclick = () => dialog.close();
      work.append(paths);
      if (
        selections.some(
          ({ save, device }) =>
            save?.type === "controller-pak" &&
            ["summercart64", "everdrive64"].includes(device),
        )
      )
        work.append(
          element(
            "p",
            translate(
              "Restore flashcart Controller Pak files to a physical Pak from the flashcart menu.",
            ),
          ),
        );
      work.append(controls);
      keep.onclick = () => write("skip");
      keep.focus();
      async function write(policy) {
        controls.querySelectorAll("button").forEach((button) => {
          button.disabled = true;
        });
        status.textContent = t("queueWriting");
        try {
          const result = await installPrepared(plan, {
            policy,
            confirmed: policy === "replace",
            signal,
            continueOnError: true,
          });
          const completed = new Set(result.completed);
          const failedKeys = new Set(
            [...plan.errors, ...plan.skipped].map((item) => item.key),
          );
          for (const item of selections) {
            const destinations = plan.entries.filter(
              (entry) => entry.key === item.key,
            );
            if (
              !failedKeys.has(item.key) &&
              destinations.length &&
              destinations.every(({ path }) => completed.has(path))
            )
              queue.remove(item.saveId, item.device);
          }
          status.textContent = "";
          showReport(work, plan, result);
        } catch (error) {
          if (error.partial) showReport(work, plan, error.partial);
          status.textContent =
            error.name === "AbortError"
              ? t("queueCancelled")
              : translate(error.message);
        } finally {
          sc.input.disabled = ed.input.disabled = false;
          finish();
        }
      }
    } catch (error) {
      status.textContent =
        error.name === "AbortError"
          ? t("queueCancelled")
          : translate(error.message);
      sc.input.disabled = ed.input.disabled = false;
      finish();
    }
  };
  render();
  if (pickNow && hasPicker) install.click();
}
export function mountQueue() {
  const button = $("[data-open-queue]");
  if (!button || $(".queue-dock")) return;
  button.onclick = () => openQueue();
  const dock = element("aside", null, {
    class: "queue-dock",
    "aria-label": t("queueTitle"),
  });
  const summary = element("button", "", {
    type: "button",
    class: "queue-summary text-button",
  });
  const install = action(`${t("installSD")} →`, true);
  const announce = element("span", "", {
    class: "sr-only queue-announcement",
    role: "status",
  });
  summary.onclick = () => openQueue();
  install.onclick = () => openQueue(true);
  if (!window.showDirectoryPicker) {
    install.disabled = true;
    install.title = t("queueBrowser");
  }
  dock.append(summary, install);
  document.body.append(dock, announce);
  refreshQueue();
}
