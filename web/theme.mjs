// Set the theme before paint; all pages work even if storage is unavailable.
let preference;
try {
  preference = localStorage.getItem("a3d-theme");
} catch {
  /* Optional preference. */
}
if (!["light", "dark"].includes(preference)) preference = null;
function apply(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    const dark = theme === "dark";
    button.setAttribute("aria-pressed", String(dark));
    button.setAttribute(
      "aria-label",
      `Switch to ${dark ? "light" : "dark"} theme`,
    );
    button.title = `Switch to ${dark ? "light" : "dark"} theme`;
  });
}
apply(preference || "dark");
document.addEventListener("DOMContentLoaded", () => {
  apply(document.documentElement.dataset.theme);
  document.querySelectorAll("[data-theme-toggle]").forEach((button) =>
    button.addEventListener("click", () => {
      preference =
        document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("a3d-theme", preference);
      } catch {
        /* Keep this session working. */
      }
      apply(preference);
    }),
  );
});
