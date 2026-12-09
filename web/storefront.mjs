import { t } from "./i18n.mjs";
import { $, element, esc, getPreference, setPreference } from "./ui.mjs";
import { chooseQueue } from "./queue-ui.mjs";

export function toggleDeviceFilter(current, selected) {
  return current === selected ? "" : selected;
}

export function renderShelf({
  platform,
  games,
  readyCount,
  chips,
  regions,
  matches,
  gameCard,
  queueOptions,
}) {
  const ps1 = platform === "playstation";
  const platformName = ps1 ? "PlayStation" : "Nintendo 64";
  const params = new URLSearchParams(location.search);
  const search = $("#search"),
    region = $("#region-filter"),
    ready = $("#ready-filter"),
    grid = $("#game-grid");
  const main = $("#archive"),
    chipsNode = $("#device-filters");
  const chipLabels = new Map(chips.map(({ id, label }) => [id, label]));
  const gameById = new Map(games.map((game) => [game.id, game]));
  const defaultView = ps1 ? "list" : "grid";
  const validView = (value) => ["list", "grid"].includes(value);
  const perPage = ps1 ? 24 : 8;
  const requestedView = params.get("view") || getPreference(`view-${platform}`);
  let view = validView(requestedView) ? requestedView : defaultView;
  let current = Number(params.get("page"));
  if (!Number.isSafeInteger(current) || current < 1) current = 1;
  let device = chipLabels.has(params.get("device")) ? params.get("device") : "";
  search.value = params.get("q") || "";
  search.placeholder = t("searchCount", {
    n: ps1 ? games.length : readyCount,
    platform: ps1 ? "PlayStation" : "N64",
  });
  region.replaceChildren(
    new Option(t("allRegions"), ""),
    ...regions.map(([id, label]) => new Option(label, id)),
  );
  region.value =
    params.get("region") || (regions.length === 1 ? regions[0][0] : "");
  if (region.selectedIndex < 0) region.value = "";
  ready.checked = params.get("ready") === "1";
  $("#hero-platform").textContent = t("heroPlatform", {
    platform: platformName,
  });
  $("#hero-summary").textContent = t("heroSummary", { n: readyCount });
  for (const { id, label, count } of [
    { id: "", label: t("allDevices") },
    ...chips,
  ]) {
    const button = element("button", id ? `${label} · ${count}` : label, {
      type: "button",
      class: `device-chip${id ? ` type-${id}` : ""}`,
      "data-device": id,
    });
    button.onclick = () => {
      device = toggleDeviceFilter(device, id);
      resetPage();
    };
    chipsNode.append(button);
  }
  const pagers = ["top", "bottom"].map((position) =>
    element("nav", null, {
      class: "shelf-pagination ps1-pagination",
      "aria-label": `${platformName} game pages (${position})`,
    }),
  );
  $("#catalog-pagination").append(pagers[0]);
  grid.after(pagers[1]);
  function render() {
    const filters = {
      q: search.value,
      region: region.value,
      ready: ready.checked,
      device,
    };
    const visible = games.filter((game) => matches(game, filters));
    const pages = Math.max(1, Math.ceil(visible.length / perPage));
    current = Math.min(current, pages);
    const first = (current - 1) * perPage;
    const shown = visible.slice(first, first + perPage);
    grid.dataset.view = view;
    grid.innerHTML = shown
      .map((game) => {
        const options = queueOptions(game, device);
        return `<article class="shelf-card">${gameCard(game)}${options.length ? `<button class="card-queue" type="button" data-queue-game="${esc(game.id)}">${t("queueAdd")}</button>` : ""}</article>`;
      })
      .join("");
    grid.setAttribute("aria-busy", "false");
    $("#empty-state").hidden = visible.length !== 0;
    $("#results-count").textContent = t(
      visible.length === 1 ? "game" : "games",
      { n: visible.length },
    );
    $("#clear-filters").hidden =
      !filters.q &&
      !filters.device &&
      !filters.ready &&
      filters.region === (regions.length === 1 ? regions[0][0] : "");
    chipsNode
      .querySelectorAll("[data-device]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.device === device),
        ),
      );
    main
      .querySelectorAll("[data-view]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.view === view),
        ),
      );
    pagers.forEach((pager, i) => {
      pager.hidden = pages === 1;
      pager.innerHTML = `<button class="text-button" data-page="prev" type="button"${current === 1 ? " disabled" : ""}>${t("previous")}</button><span aria-live="polite">${t("page", { current, total: pages })}</span><button class="text-button" data-page="next" type="button"${current === pages ? " disabled" : ""}>${t("next")}</button>`;
      if (i)
        pager.prepend(
          element(
            "span",
            t("resultsRange", {
              first: first + 1,
              last: first + shown.length,
              n: visible.length,
            }),
            { class: "page-range" },
          ),
        );
    });
    const url = new URL(location.href);
    for (const field of [
      "q",
      "region",
      "ready",
      "device",
      "page",
      "view",
      "platform",
    ])
      url.searchParams.delete(field);
    if (ps1 || params.has("platform"))
      url.searchParams.set("platform", platform);
    for (const [key, value] of Object.entries(filters))
      if (
        value &&
        (key !== "region" ||
          value !== (regions.length === 1 ? regions[0][0] : ""))
      )
        url.searchParams.set(key, value === true ? "1" : value);
    if (current > 1) url.searchParams.set("page", current);
    if (view !== defaultView) url.searchParams.set("view", view);
    history.replaceState(null, "", url);
  }
  function resetPage() {
    current = 1;
    render();
  }
  function clear() {
    search.value = "";
    device = "";
    region.value = regions.length === 1 ? regions[0][0] : "";
    ready.checked = false;
    resetPage();
  }
  grid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-queue-game]");
    if (!button) return;
    const game = gameById.get(button.dataset.queueGame);
    chooseQueue(game.title, queueOptions(game, device));
  });
  pagers.forEach((pager, i) =>
    pager.addEventListener("click", (event) => {
      const button = event.target.closest("[data-page]");
      if (!button) return;
      const direction = button.dataset.page;
      current += direction === "next" ? 1 : -1;
      render();
      if (i) {
        const firstGame = $(".game-card", grid);
        firstGame?.focus({ preventScroll: true });
        firstGame?.scrollIntoView({ block: "start", behavior: "instant" });
      } else
        (
          $(`[data-page="${direction}"]:enabled`, pager) ||
          $("[data-page]:enabled", pager)
        )?.focus({ preventScroll: true });
    }),
  );
  $("#search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    resetPage();
  });
  search.addEventListener("input", resetPage);
  region.addEventListener("change", resetPage);
  ready.addEventListener("input", resetPage);
  $("#clear-filters").onclick = clear;
  $("#empty-clear").onclick = clear;
  main.querySelectorAll("[data-view]").forEach((button) => {
    const label = t(button.dataset.view);
    button.setAttribute("aria-label", label);
    button.title = label;
    button.onclick = () => {
      view = button.dataset.view;
      setPreference(`view-${platform}`, view);
      render();
    };
  });
  render();
  return render;
}
