const badges = [
  {
    id: "unlocks",
    label: "All Unlockables",
    paths:
      '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2M12 14v3"/>',
  },
  {
    id: "final",
    label: "Final Save Point",
    paths: '<path d="M6 22V3m0 1h12l-3 4 3 4H6"/><path d="M3 22h6"/>',
  },
  {
    id: "complete",
    label: "100% Completion",
    paths: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
  },
];

export function progressBadges(save) {
  // Collection-wide blurbs and empty cards cannot substantiate per-card progress.
  if (save.inspection?.empty || save.description_scope === "game") return [];
  const text = (save.description || "").replace(/\s+/g, " ").trim();
  const label = save.progress_label?.toLowerCase();
  const matches = [
    label === "all unlockables" ||
      /\b(?:all unlockables(?:\s+(?:unlocked|obtained|available))?|everything (?:is\s+)?unlocked|all content (?:is\s+|are\s+)?unlocked)\b/i.test(
        text,
      ),
    label === "final save point" ||
      /\b(?:final|last)\s+(?:save\s*(?:point|spot)|checkpoint)\b/i.test(text),
    label === "100% completion" ||
      /(?:^|[^\d])100\s*%\s*(?:clear(?:ed)?\b|complet(?:e(?:d)?|ion)\b|beaten game\b|game (?:complet|status)|of the game completed\b|all done\b|[,.!?]|$)|\b(?:game|story)\s+(?:is\s+)?(?:completed|cleared)\s+(?:at\s+)?100\s*%/i.test(
        text,
      ),
  ];
  // Avoid upgrading descriptions that explicitly disavow completion/unlocks.
  return badges.filter((_, index) => {
    if (!matches[index]) return false;
    if (
      index === 2 &&
      /\b(?:not|almost|nearly|less than)\s+100\s*%/i.test(text)
    )
      return false;
    if (index === 0 && /\bnot\s+(?:everything|all)\b/i.test(text)) return false;
    return true;
  });
}

function icon({ paths }) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

export function badgeHeading(title, badges, heading) {
  const main = badges.find((b) => b.label === title);
  return `<h3${main ? ` class="progress-heading-icon badge-${main.id}"` : ""}>${main ? icon(main) : ""}${heading}</h3>`;
}

export function badgesHtml(badges, title) {
  const extras = badges.filter((b) => b.label !== title);
  return extras.length
    ? `<div class="progress-badges" aria-label="Described progress">${extras.map((b) => `<span class="progress-badge badge-${b.id}">${icon(b)}${b.label}</span>`).join("")}</div>`
    : "";
}
