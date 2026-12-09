import { $, getPreference, setPreference } from "./ui.mjs";
import { locale, t, translatePage } from "./i18n.mjs";
import { mountQueue } from "./queue-ui.mjs";
import { ps1ShareUrl } from "./ps1-model.mjs";

const platform = document.documentElement.dataset.platform;
const search = $("#search");
const base = new URL(".", document.baseURI);
const params = new URLSearchParams(location.search);
if (search) {
  $("#search-form [name=platform]").value = platform;
  if (locale === "ru") {
    const field = document.createElement("input");
    Object.assign(field, { type: "hidden", name: "lang", value: locale });
    $("#search-form").append(field);
  }
  $(".command-bar kbd").textContent = /Mac|iPhone|iPad/.test(navigator.platform)
    ? "⌘K"
    : "Ctrl K";
  search.placeholder = `${t("search")}…`;
  document.addEventListener("keydown", (event) => {
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === "k" &&
      !$("dialog[open]")
    ) {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });
}
for (const link of document.querySelectorAll(".platform-switch a")) {
  if (link.dataset.platform === platform)
    link.setAttribute("aria-current", "page");
  const url = new URL(link.href);
  if (params.has("lang")) url.searchParams.set("lang", locale);
  link.href = url;
}
for (const link of document.querySelectorAll(
  '.header-guide, .mobile-guide, .site-footer a[href="credits.html"], .site-footer a[href="guide.html"]',
)) {
  const url = new URL(link.href);
  if (platform === "playstation") url.searchParams.set("platform", platform);
  if (params.has("lang")) url.searchParams.set("lang", locale);
  link.href = url;
}
if (platform === "playstation" && $(".header-share"))
  $(".header-share").href = ps1ShareUrl();
const toggle = $("[data-language-toggle]");
const language = locale === "ru" ? "en" : "ru";
if (toggle) {
  toggle.textContent = language.toUpperCase();
  toggle.title = toggle.ariaLabel =
    locale === "ru" ? "Язык: английский" : "Language: Russian";
  toggle.onclick = () => {
    setPreference("language", language);
    const url = new URL(location.href);
    url.searchParams.set("lang", language);
    location.assign(url);
  };
}
// Preserve the explicit language in internal links when browser storage is blocked.
if (params.has("lang") && getPreference("language") !== locale) {
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (
      !link ||
      link.hasAttribute("download") ||
      link.getAttribute("href").startsWith("#")
    )
      return;
    const url = new URL(link.href);
    if (
      url.origin === base.origin &&
      url.pathname.startsWith(base.pathname) &&
      !url.pathname.includes("/data/")
    ) {
      url.searchParams.set("lang", locale);
      link.href = url;
    }
  });
}
document.documentElement.lang = locale;
translatePage();
mountQueue();
