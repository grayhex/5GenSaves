# Maintaining the archive

The player-facing site and README are built around `catalog.json`. Save manifests, catalog schema and conversion tools retain their existing architecture for future A3D Manager and Analogue3DDesktop integrations.

## Development

Use Python 3.12+ and Node.js 24. Install dependencies in the checkout.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci
.venv/bin/python scripts/catalog.py
npm run build -- --update-readme
python3 -m http.server 3000 --directory _site
```

If this cloud instance's home directory is read-only, use `npm --cache /tmp/a3d-npm-cache ci`. The generated `_site` directory is ignored and rebuilt from source. No server-side application or database is required.

```sh
.venv/bin/python -m unittest discover -s tests -v
npm test
npx playwright install chromium
npm run test:browser
```

When using an existing system Chromium locally, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium` for the browser test command. CI uses Ubuntu 24.04, supported by the pinned Playwright release, and installs its browser and system dependencies. Browser traces are uploaded on failures.

## Content and presentation

- `catalog.json` supplies every save's identity, description, author, region, compatibility, permission, source, conversion recipe and installation method.
- `web/game-art.json` contains only original-cover image references and source attribution, keyed by cartridge ID. It contains no duplicate save descriptions or compatibility data. Current images are remotely served from a pinned Libretro Thumbnails revision. Missing covers receive a title fallback.
- `web/index.html`, `styles.css` and `app.mjs` provide the player interface. Search and filters work locally and can be shared through the URL.
- `scripts/reference/conversion.mjs` retains the JavaScript converter for future tools and regression checks; it is not part of the website.
- `web/guide.html` and `credits.html` are player-facing English pages.
- `npm run build -- --update-readme` refreshes the delimited README statistics from the catalog. The main-branch update job commits changed statistics and the generated catalog.

Build output preserves the catalog bytes and copies only permission-approved bundled payloads. External RAW links are never fetched or copied into the deployment artifact. Build cleanup prevents stale files from surviving a later removal. External originals and local preparation results remain outside the repository and Pages artifact.

## Player downloads

The site groups by game, then progress, then device. Only validated prepared `saves[].downloads` receive buttons. `delivery=external` links directly to an already prepared source-archive file without mirroring it; bundled packages still require explicit redistribution permission. [Release preparation](releases.md) documents ZIP paths, permission gates and current SummerCart64 menu behavior. [Historical audit](historical-archive.md) covers real external sources that do not yet have public exports.

Python converters and the JavaScript reference under `scripts/` remain available for maintainer use. There is no player upload, source selection or browser conversion flow.

## Submissions

Players submit Memories, Paks and flashcart/emulator cartridge saves as original ZIPs with plain-language details through GitHub. The read-only submission workflow can inspect attachments and run explicit reviewed normalization plans before publication. The issue template is in `.github/ISSUE_TEMPLATE/submit-save.yml`. Game-specific links prefill the game title in the submission form. Maintainers verify attribution, redistribution permission, cartridge identity, firmware and claimed testing, then create the manifest and PR.

[Prepared releases](releases.md) · [Historical permission queue](historical-archive.md) · [Detailed contribution workflow](contributions.md) · [Save formats](formats.md) · [Cartridge normalization and hardware capture](cartridge-saves.md) · [Integration contract](integration.md).

## PlayStation

[PlayStation source adapter, device paths, submission review and integration contract](playstation.md) document the independent PS1 collection. The N64 root catalog remains schema version 4. The PS1 site packages unchanged, checksum-verified cards in a ZIP worker; it does not convert them.

## GitHub Pages

The `catalog.yml` workflow runs Python validation, JavaScript regression tests, the static build and browser-flow tests before deploying. PRs run checks and produce the catalog artifact. Pushes to `main` and manual dispatches on `main` also publish the Pages artifact. Other branches produce a downloadable `archive-preview` artifact. A separate main-branch job refreshes committed catalog/statistics files.

Enable **Settings → Pages → Build and deployment → Source → GitHub Actions** once. Deployment uses `pages: write`, `id-token: write` and the `github-pages` environment. The repository's github-pages environment permits main only; the workflow respects that policy and never attempts feature-branch deployment. Main remains the publication branch.

```sh
gh workflow run catalog.yml --ref main
```

The site uses relative paths under either repository name. The public URL is `https://grayhex.github.io/5GenSaves/`. Public links become available after a successful deployment. Keep the deployment URL and source branch visible in release reports.

Project and source-metadata license notices are copied into the Pages `licenses/` directory. Converter dependencies are development-only. The storefront ships fflate for packaging unchanged PS1 cards into ZIPs. Cover art and the original generated banner are credited on the site.

## Themes and counts

`web/theme.mjs` applies the saved light/dark preference before paint and defaults to dark for new visitors, regardless of the system theme. The same toggle is available on every page. The hero artwork is light in light mode and dark in dark mode; retail covers retain their colors and aspect ratios. The shared SVG mark supplies the header logo and favicon.

Card and banner labels derive from `readyDownloads` and count distinct audited game-content identities per device (save IDs when no audit exists), never research-only sources or unavailable placeholders. One save offered on SC64 and ED64 is counted once in each device label. Every row reserves Memory, Controller Pak and flashcart positions; unavailable targets use disabled buttons without download URLs.

## Content audit and player descriptions

[Content audit](content-audit.md) documents the full original-to-export comparison, equivalent-source grouping and the player test-report form. Run it when prepared exports change. Existing descriptions and file hashes remain scoped to a specific content identity. Player reports are reviewed before updating the existing manifest; flashcart tests never become Analogue 3D hardware verification automatically.

## 5GenSaves branding and repository rename

The application and documentation use 5GenSaves. The owner renamed the GitHub repository to `grayhex/5GenSaves`. Public source/documentation links use that name. The Pages build also reads `GITHUB_REPOSITORY` and rewrites storefront GitHub links and generated README Pages links for the actual deployment repository. `web/site.mjs` centralizes dynamic form/record URLs. Relative assets and game links work under either Pages prefix. Historical source URLs, permission evidence and schema `$id` values retain their original identity; both old and new owned PS1 repository identities are accepted. Legacy theme/PS1 preferences are read during migration; new preferences use the 5GenSaves keys. Existing backup folders are never renamed.

After renaming, rerun **Archive checks and GitHub Pages** on main if the rename itself did not trigger a deployment. Confirm Pages remains configured for GitHub Actions. No catalog IDs, save hashes or source manifests change for the rename.

## Compact pages and N64 SD installation

The catalog places its welcome artwork beside search, filters, collection controls and pagination. Platform links have no fragment, and pagination no longer scrolls the page. Game pages keep one progress panel visible using accessible keyboard-operable tabs; `?save=<id>` links select an exact variant. Untested numbering is presentation only and never changes save IDs. Long progress descriptions can scroll inside their panel; full original source notes remain expandable.

`web/sd-files.mjs` owns common preflight, conflict, backup and verified-write operations for both platforms. `web/ps1-sd.mjs` retains its existing public API and adds PS1-specific structural checks before calling that writer. `web/n64-sd.mjs` checks a ready export's download hash/size, extracts only its expected ZIP member and verifies its canonical hash; external RAW exports are checked against their own audited export hashes. No save conversion runs in the browser.

N64 Virtual Paks are resolved against existing `System/Library/N64/Games` or `Library/N64/Games` directories by exact cartridge ID. Missing/ambiguous folders stop installation. Native Memory paths retain `Memories/N64/` and exact PNG filenames. Flashcart cartridge saves use the user's selected ROM basename: SC64 uses the ROM directory's `saves/` subfolder by default (or beside the ROM when disabled), ED64 uses `ED64/gamedata` with an explicit older `ED64/save` option. Only directory entries and filenames are enumerated, never ROM bytes. Pak dumps use their reviewed Pak destinations and still require a physical Pak restore through the menu.

Tests cover real bundled export profiles, damaged/extra-member packages, both Analogue layouts and cartridge revisions, nested/renamed game filenames, menu layouts, native Memory paths and preflight/backup/cancel/conflict handling with in-memory SD handles. Browser tests exercise native-Pak and both flashcart installs, not physical hardware.

The theme bootstrap selects platform colors before first paint: Nintendo 64 keeps warm green surfaces, PlayStation uses cool blue surfaces in both light and dark modes. Device/status colors keep their meaning.

The build emits compact `data/browse-nintendo-64.json` and `data/browse-playstation.json` from the same catalog for the storefront. `data/catalog.json` retains the complete integration data. The banner uses WebP in the storefront and PNG in the README and social previews.
