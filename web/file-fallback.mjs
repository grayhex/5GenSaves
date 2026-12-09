import { ExternalSourceError } from "./integrity.mjs";
import { element } from "./ui.mjs";
import { t } from "./i18n.mjs";

export async function withFileFallback(load, mount, signal) {
  try {
    return await load();
  } catch (error) {
    if (!(error instanceof ExternalSourceError)) throw error;
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    return new Promise((resolve, reject) => {
      const area = element("section", null, { class: "file-fallback" });
      area.append(element("p", t("externalUnavailable")));
      const link = element("a", t("sourceDownload"), {
        href: error.url,
        target: "_blank",
        rel: "noopener noreferrer",
      });
      const label = element("label", t("dropFile"), { class: "file-drop" });
      const input = element("input", null, {
        type: "file",
        "aria-label": t("chooseFile"),
      });
      label.append(input);
      const status = element("p", "", { role: "status" });
      const skip = element("button", t("skipFile"), {
        type: "button",
        class: "text-button",
      });
      let reading = false;
      function finish(callback, value) {
        signal?.removeEventListener("abort", abort);
        area.remove();
        callback(value);
      }
      function abort() {
        finish(reject, new DOMException("Cancelled", "AbortError"));
      }
      async function accept(file) {
        if (!file || reading) return;
        reading = true;
        input.disabled = true;
        status.textContent = t("checkingFile");
        try {
          finish(resolve, await load(file));
        } catch (failure) {
          status.textContent = t("localMismatch");
        } finally {
          reading = false;
          input.disabled = false;
          input.value = "";
        }
      }
      input.onchange = () => accept(input.files[0]);
      label.ondragover = (event) => event.preventDefault();
      label.ondrop = (event) => {
        event.preventDefault();
        if (event.dataTransfer.files.length === 1)
          accept(event.dataTransfer.files[0]);
        else status.textContent = t("oneFile");
      };
      skip.onclick = () =>
        finish(reject, new DOMException("Skipped", "SkipError"));
      signal?.addEventListener("abort", abort, { once: true });
      area.append(link, label, status, skip);
      mount.append(area);
      link.focus();
    });
  }
}
