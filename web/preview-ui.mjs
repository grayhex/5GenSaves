import { withFileFallback } from "./file-fallback.mjs";
import { t } from "./i18n.mjs";
import { inspectMcdSlots, inspectPakNotes } from "./save-preview.mjs";
import { element } from "./ui.mjs";

export async function showSavePreview(type, load) {
  const dialog = element("dialog", null, {
    class: "save-preview",
    "aria-labelledby": "preview-title",
  });
  const heading = element("h2", t("preview"), { id: "preview-title" });
  const close = element("button", "×", {
    class: "close-button",
    type: "button",
    "aria-label": t("close"),
  });
  const header = element("div", null, { class: "dialog-header" });
  header.append(heading, close);
  const status = element("p", t("previewLoading"), { role: "status" });
  dialog.append(header, status);
  const abort = new AbortController();
  close.onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    abort.abort();
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
  try {
    const bytes = await withFileFallback(
      (file) => load({ file, signal: abort.signal }),
      dialog,
      abort.signal,
    );
    const report =
      type === "mcd" ? inspectMcdSlots(bytes) : inspectPakNotes(bytes);
    status.textContent = t(type === "mcd" ? "psSlots" : "pakSlots", {
      ...report,
      notes: report.entries.length,
    });
    const list = element("ul", null, { class: "preview-slots" });
    for (const slot of report.entries) {
      const row = element("li");
      if (slot.icon) {
        const canvas = element("canvas", null, {
          width: "16",
          height: "16",
          "aria-hidden": "true",
        });
        canvas
          .getContext("2d")
          .putImageData(new ImageData(slot.icon, 16, 16), 0, 0);
        row.append(canvas);
      }
      row.append(
        element("strong", slot.title || slot.code || t("unknownTitle")),
        element("small", `${t("slot", { n: slot.slot })} · ${slot.code}`),
      );
      list.append(row);
    }
    dialog.append(list);
  } catch (error) {
    if (!abort.signal.aborted) status.textContent = t("previewUnavailable");
  }
}
