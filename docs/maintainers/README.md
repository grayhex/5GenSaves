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
- `web/conversion.mjs` implements browser-side preparation. Input and output SHA-256 must match the existing catalog. Preserve parity with the Python converters when changing formats.
- `web/guide.html` and `credits.html` are player-facing English pages.
- `npm run build -- --update-readme` refreshes the delimited README statistics from the catalog. The main-branch update job commits changed statistics and the generated catalog.

Build output preserves the catalog bytes and copies only permission-approved bundled payloads. Build cleanup prevents stale files from surviving a later removal. External originals and local preparation results remain outside the repository and Pages artifact.

## Player downloads

`installation.category = direct` describes an SD-card destination. It does not mean the historical source is already in the right format. The storefront derives a separate delivery label.

- Ready to copy for a bundled artifact or an already matching RAW source.
- Prepare in browser for an SD-targeted entry with an archive/conversion recipe.
- Hardware required for cartridge memory.
- Experimental when explicitly classified or known incompatible.

Compatibility labels independently report documented hardware tests, bounded format checks and untested console behavior. Current source progress descriptions remain author claims.

Raw GitHub sources allow automatic cross-origin retrieval. Other sources may require the player to download the original manually and select that local file. Preparation verifies source length/hash, applies the catalog recipe, verifies output length/hash and creates a browser download. The file is never uploaded to a conversion service. UI state invalidates pending work when another save is opened or the dialog is closed.

Wii exports use pure-JavaScript AES and MD5 with the same explicitly documented public SD format constants as the Python implementation. These are public format constants, not account credentials. The Wii certificate chain remains unverified. ZIP extraction is bounded to the declared member. Every current source/output pair was checked against both Python and browser implementations during initial development.

## Submissions

Players submit their original ZIP and plain-language details through GitHub. The issue template is in `.github/ISSUE_TEMPLATE/share-save.yml`. The website's prefilled submission link also works before that template is merged to the default branch. Maintainers verify attribution, redistribution permission, cartridge identity, firmware and claimed testing, then create the manifest and PR.

[Detailed contribution workflow](contributions.md) · [CLI setup and installation reference](legacy-workflow.md) · [Save formats](formats.md) · [Cartridge normalization and hardware capture](cartridge-saves.md) · [Integration contract](integration.md) · [Source research](research.md) · [Memory research](memory-research.md).

## GitHub Pages

The `catalog.yml` workflow runs Python validation, JavaScript regression tests, the static build and browser-flow tests before deploying. PRs run checks and produce the catalog artifact. Pushes to `main` and manual dispatches also publish the Pages artifact. A separate main-branch job refreshes committed catalog/statistics files.

Enable **Settings → Pages → Build and deployment → Source → GitHub Actions** once. Deployment uses `pages: write`, `id-token: write` and the `github-pages` environment. Manual dispatches may publish the chosen branch when the repository's environment policy allows it. Main remains the automatic publication branch.

```sh
gh workflow run catalog.yml --ref main
```

The site uses relative paths and works under `/Analogue3DSaves/`. Its public URL is `https://grayhex.github.io/Analogue3DSaves/`. Public links become available after a successful deployment. Keep the deployment URL and source branch visible in release reports.

The production bundle retains legal notices. Complete dependency and metadata license notices are copied into the Pages `licenses/` directory. Cover art and the original generated banner are credited on the site.
