import { getPreference } from "./ui.mjs";
import { ru, legacyRu } from "./ru.mjs";

export const locale =
  typeof location === "undefined"
    ? "en"
    : (new URLSearchParams(location.search).get("lang") ||
          getPreference("language")) === "ru"
      ? "ru"
      : "en";

const en = {
  search: "Search games",
  guide: "Guide",
  share: "Share Save",
  searchCount: "Search {n} {platform} games…",
  heroTitle: "Find a save. Play.",
  heroIntro: "Community saves and a built-in SD installer.",
  heroPlatform: "{platform} community archive",
  heroSummary: "{n} games with saves ready to download",
  catalog: "Save catalog",
  region: "Region",
  ready: "Ready for SD",
  clear: "Clear filters",
  loading: "Opening the games…",
  allRegions: "All regions",
  allDevices: "All Devices",
  grid: "Grid",
  list: "List",
  games: "{n} games",
  game: "{n} game",
  resultsRange: "{first}–{last} of {n} games",
  previous: "← Previous",
  next: "Next →",
  page: "Page {current} of {total}",
  queueTitle: "SD Install Queue",
  queueCount: "SD Queue ({n})",
  queueAdd: "+ SD Queue",
  queueEmpty: "Choose a save and device from a game to start your queue.",
  queueSelected: "SD Install Queue: {n} saves selected",
  queueAddTitle: "Queue a save for {game}",
  queueAdded: "Added to SD Queue",
  queueDuplicate: "Already queued or queue is full.",
  add: "Add to queue",
  remove: "Remove",
  close: "Close",
  installSD: "Install to SD Card",
  skip: "Skip",
  queuePrepare:
    "Turn off your console. Choose the SD card root once for this batch.",
  queueBrowser:
    "Direct SD installation requires Chrome or Edge. ZIP and file downloads work in this browser.",
  queueChecking: "Checking the queue and your SD card…",
  queueUnavailable: "This save is no longer available.",
  queuePaths: "Review destinations before writing.",
  queueConflict:
    "Existing saves differ. Keep them or confirm replacement after a verified backup.",
  queueKeep: "Install and keep existing saves",
  queueReplace: "Back up & replace",
  queueWrite: "Write files to SD",
  queueWriting: "Writing and verifying files…",
  queueReport:
    "{copied} written · {backups} backups · {skipped} skipped · {errors} errors",
  queueCancelled: "Cancelled. Completed copies and backups are kept.",
  backupFolder: "Backups: {path}",
  savesFolder: "SummerCart64: Use Saves Folder",
  legacyEverDrive: "EverDrive: older ED64/save folder",
  chooseRom: "Choose the matching NTSC-U game file for {game}",
  chooseGame: "Choose your game file…",
  romNamesOnly: "Only filenames are read.",
  externalUnavailable:
    "The external server is unavailable. Download the save from the direct link, then drop it here to continue.",
  sourceDownload: "Open direct download ↗",
  dropFile: "Drop the downloaded save here or choose a file",
  chooseFile: "Choose downloaded save",
  skipFile: "Skip this save",
  checkingFile: "Checking the file against the catalog…",
  localMismatch:
    "This file does not match the catalog. Choose the exact download from the direct link.",
  oneFile: "Drop one file at a time.",
  preview: "Preview slots",
  previewLoading: "Reading the save directory…",
  previewUnavailable: "This save directory could not be read.",
  psSlots: "{used} / 15 blocks used · {notes} saves",
  pakSlots: "{notes} / 16 notes · {free} / 123 pages free",
  unknownTitle: "Unnamed save",
  slot: "Slot {n}",
  noGames: "No games found.",
  showAll: "Show all games",
  retryLoad: "The archive couldn’t load.",
  themeLight: "Switch to light theme",
  themeDark: "Switch to dark theme",
};
export function t(key, values = {}) {
  return ((locale === "ru" && ru[key]) || en[key] || key).replace(
    /\{(\w+)\}/g,
    (match, name) => values[name] ?? match,
  );
}
export function translate(text) {
  if (locale !== "ru") return text;
  if (Object.hasOwn(legacyRu, text)) return legacyRu[text];
  for (const [pattern, replacement] of localizedPatterns)
    if (pattern.test(text)) return text.replace(pattern, replacement);
  return text;
}
const localizedPatterns = [
  [
    /^Copy (.+) into ED64\/gamedata\. This path applies to X5\/X7 OS 3\.07–3\.11; older menus may use ED64\/save\.$/,
    "Скопируй $1 в ED64/gamedata для X5/X7 с ОС 3.07–3.11. Старые меню могут использовать ED64/save.",
  ],
  [
    /^Copy (.+) into the saves folder beside your matching USA game\. Keep Use Saves Folder enabled in N64FlashcartMenu \(the default\)\.$/,
    "Скопируй $1 в папку saves рядом с нужной игрой USA. Оставь настройку Use Saves Folder в N64FlashcartMenu включённой.",
  ],
  [
    /^The game filename must be (.+)\.z64 \(or \.n64\/\.v64\)\. If yours has another name, rename the SAV to match it\. With Use Saves Folder off, put the SAV beside the game instead\.$/,
    "Файл игры должен называться $1.z64 (или .n64/.v64). Если имя другое, переименуй сохранение в соответствии с ним. Если Use Saves Folder выключена, положи SAV рядом с игрой.",
  ],
  [
    /^Check that the existing game folder ends in ([0-9a-f]{8}); replace only its controller_pak\.img\. Enable the Virtual Controller Pak for this game\.$/,
    "Убедись, что имя папки игры заканчивается на $1. Замени только controller_pak.img и включи для игры виртуальный Controller Pak.",
  ],
  [
    /^On your SD card, find the existing Library → N64 → Games → (.+) folder \(check inside System if needed\)\. Copy the downloaded (.+) into it\.$/,
    "На SD-карте найди Library → N64 → Games → $1 (при необходимости посмотри внутри System) и скопируй туда $2.",
  ],
  [
    /^Copy (.+) to ED64\/gamedata on the SD card\. In the EverDrive file browser, open the MPK file\.$/,
    "Скопируй $1 в ED64/gamedata на SD-карте и открой MPK в меню файлов EverDrive.",
  ],
  [
    /^Copy (.+) into cpak_saves on your SummerCart64 SD card\. Browse to the MPK in N64FlashcartMenu and open it\.$/,
    "Скопируй $1 в cpak_saves на SD-карте SummerCart64 и открой MPK в N64FlashcartMenu.",
  ],
  [
    /^Ready\. (\d+) cards downloaded for (.+)\. Open the ZIP and keep its folders when copying to your SD card\.$/,
    "Скачано карт: $1 для $2. Открой ZIP и сохрани его структуру при копировании на SD-карту.",
  ],
  [
    /^Finished: (\d+) installed, (\d+) kept, (\d+) empty or unreviewed cards skipped\.(?: (\d+) backups are in (.+)\.)?$/,
    (_match, copied, kept, skipped, backups, path) =>
      `Установлено: ${copied} · Оставлено: ${kept} · Пропущено: ${skipped}${backups ? ` · Копий: ${backups} (${path})` : ""}.`,
  ],
  [
    /^(\d+) original cards are available\. (\d+) are empty or have source-format warnings; they are included in the complete archive with a report, but skipped by the SD installer\.$/,
    "Исходных карт: $1, из них $2 пусты или требуют проверки формата. Эти карты включены в полный архив с отчётом. Установщик их пропускает.",
  ],
  [
    /^Extract the ZIP to the SD card root, keeping its (.+) folder\.$/,
    "Распакуй ZIP в корень SD-карты, сохраняя папку $1.",
  ],
  [
    /^Use the matching regional game\. Select channel (\d+) on your card; xStation can select the GameID automatically with supported firmware\.$/,
    "Запусти нужную региональную версию игры и выбери канал $1. xStation может выбрать GameID автоматически при поддержке в прошивке.",
  ],

  [
    /^Shared by (.+) · Console restore not yet tested(.*)$/,
    "Автор: $1 · Восстановление на консоли ещё не проверено$2",
  ],
  [/^Untested( #\d+)?$/, "Не проверено$1"],
  [/^Card (\d+)$/, "Карта $1"],
  [/^Channel (\d+)$/, "Канал $1"],
  [
    /^PlayStation memory card · Channel (\d+)$/,
    "Карта памяти PlayStation · Канал $1",
  ],
  [/^(\d+) saves? available$/, "Сохранений: $1"],
  [/^(\d+) cards?$/, "Карт: $1"],
  [/^Choose your game…$/, "Выбери игру…"],
  [/^Destination:(.*)$/, "Путь назначения:$1"],
  [
    /^Checking card (\d+) of (\d+)(?: before writing)?…$/,
    "Проверяем карту $1 из $2…",
  ],
  [
    /^Writing and verifying card (\d+) of (\d+)…$/,
    "Запись и проверка карты $1 из $2…",
  ],
  [/^Download (\d+) ready cards$/, "Скачать готовые карты ($1)"],
  [/^Download all (\d+) originals$/, "Скачать все оригиналы ($1)"],
  [
    /^(\d+) channels already contain different cards\.$/,
    "Каналов с другими картами: $1.",
  ],
  [/^Back up & replace (\d+) cards$/, "Сделать копии и заменить ($1)"],
  [/^(\d+) cards downloaded(.*)$/, "Скачано карт: $1.$2"],
];
export function translatePage(root = document) {
  if (root === document && locale === "ru")
    document.title = translate(document.title);
  root.querySelectorAll("[data-msg]").forEach((node) => {
    node.textContent = t(node.dataset.msg);
  });
  if (locale !== "ru") return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest("script, style, [data-source-text]")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const key = node.data.trim().replace(/\s+/g, " ");
    const value = translate(key);
    if (value !== key)
      node.data = node.data.replace(node.data.trim(), () => value);
  }
  for (const node of root.querySelectorAll(
    "[aria-label], [title], [placeholder]",
  )) {
    for (const name of ["aria-label", "title", "placeholder"]) {
      if (node.hasAttribute(name))
        node.setAttribute(name, translate(node.getAttribute(name)));
    }
  }
}
