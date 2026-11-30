// One visible save at a time; deep links and keyboard navigation retain its identity.
export function progressTabs(root, labels) {
  const panels = [...root.querySelectorAll(".progress-card")];
  if (panels.length < 2) return;
  const list = document.createElement("div");
  list.className = "save-tabs";
  list.role = "tablist";
  list.setAttribute("aria-label", "Save variants");
  const requested = new URL(location.href).searchParams.get("save");
  let selected = Math.max(
    0,
    panels.findIndex((p) => p.dataset.saveId === requested),
  );
  const buttons = panels.map((panel, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.role = "tab";
    button.id = `save-tab-${i}`;
    button.textContent = labels[i];
    button.setAttribute("aria-controls", `save-panel-${i}`);
    panel.id = `save-panel-${i}`;
    panel.role = "tabpanel";
    panel.setAttribute("aria-labelledby", button.id);
    panel.tabIndex = 0;
    button.onclick = () => activate(i, true);
    button.onkeydown = (e) => {
      const key = e.key;
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
      e.preventDefault();
      const next =
        key === "Home"
          ? 0
          : key === "End"
            ? panels.length - 1
            : (i + (key === "ArrowRight" ? 1 : -1) + panels.length) %
              panels.length;
      activate(next, true);
      buttons[next].focus();
    };
    list.append(button);
    return button;
  });
  function activate(index, update) {
    selected = index;
    panels.forEach((p, i) => {
      p.hidden = i !== index;
      buttons[i].setAttribute("aria-selected", String(i === index));
      buttons[i].tabIndex = i === index ? 0 : -1;
    });
    if (update) {
      const url = new URL(location.href);
      url.searchParams.set("save", panels[index].dataset.saveId);
      history.replaceState(null, "", url);
    }
  }
  panels[0].parentElement.before(list);
  activate(selected, false);
}
export function numberedProgress(saves, title) {
  let untested = 0;
  return saves.map((save) =>
    title(save) === "Untested" ? `Untested #${++untested}` : title(save),
  );
}
