// Platform colors are selected before paint, including direct game-page links.
document.documentElement.dataset.platform =
  new URLSearchParams(location.search).get("platform") === "playstation" ||
  location.pathname.includes("/games/ps1-")
    ? "playstation"
    : "nintendo-64";
// Set the theme before paint; all pages work even if storage is unavailable.
let preference;
try {
  preference =
    localStorage.getItem("5gensaves-theme") ||
    localStorage.getItem("a3d-theme");
} catch {
  /* Optional preference. */
}
if (!["light", "dark"].includes(preference)) preference = null;
function themeLabel(dark) {
  const explicit = new URLSearchParams(location.search).get("lang");
  let language = explicit;
  try { language ||= localStorage.getItem("5gensaves-language"); } catch {}
  if (language === "ru") return dark ? "Включить светлую тему" : "Включить тёмную тему";
  return `Switch to ${dark ? "light" : "dark"} theme`;
}
function apply(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    const dark = theme === "dark";
    button.setAttribute("aria-pressed", String(dark));
    button.setAttribute(
      "aria-label",
      themeLabel(dark),
    );
    button.title = themeLabel(dark);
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
        localStorage.setItem("5gensaves-theme", preference);
      } catch {
        /* Keep this session working. */
      }
      apply(preference);
    }),
  );
});
