import { build } from "esbuild";
import { createHash } from "node:crypto";
import { deviceCounts } from "./model.mjs";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "_site");
const repository = process.env.GITHUB_REPOSITORY || "grayhex/5GenSaves";
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository))
  throw new Error("Invalid repository identity");
const brandLinks = (text) =>
  text.replace(
    /https:\/\/github\.com\/grayhex\/(?:Analogue3DSaves|5GenSaves)/g,
    `https://github.com/${repository}`,
  );
const catalogBytes = readFileSync(join(root, "catalog.json"));
const catalog = JSON.parse(catalogBytes);
if (catalog.schema_version !== 4)
  throw new Error("The player archive requires catalog schema v4.");
rmSync(output, { recursive: true, force: true });
mkdirSync(join(output, "data"), { recursive: true });
const brand = readFileSync(
  join(root, "web/assets/brand-mark.svg"),
  "utf8",
).replace("<svg ", '<svg class="brand-mark" aria-hidden="true" ');
const header = readFileSync(join(root, "web/header.html"), "utf8").replaceAll("__BRAND_MARK__", brand);
for (const file of ["index.html", "guide.html", "credits.html"])
  writeFileSync(
    join(output, file),
    brandLinks(readFileSync(join(root, "web", file), "utf8")).replaceAll(
      "__SITE_HEADER__",
      brandLinks(header),
    ),
  );
cpSync(join(root, "web/styles.css"), join(output, "styles.css"));
cpSync(join(root, "web/assets"), join(output, "assets"), { recursive: true });
writeFileSync(join(output, "data/catalog.json"), catalogBytes);
writeFileSync(join(output, "data/manifest.json"), JSON.stringify({
  schemaVersion: catalog.schema_version,
  generatedAt: new Date().toISOString(),
  catalogSha256: createHash("sha256").update(catalogBytes).digest("hex"),
  counts: {
    "nintendo-64": { games: catalog.games.length, saves: catalog.saves.length, readyGames: catalog.games.filter((game) => game.ready_save_count > 0).length, devices: deviceCounts(catalog.saves) },
    playstation: { games: catalog.playstation.games.length, saves: catalog.playstation.saves.length },
  },
}, null, 2) + "\n");
// Keep the complete integration API while sending each storefront its own data.
for (const [platform, data] of [
  [
    "nintendo-64",
    { games: catalog.games, saves: catalog.saves, regions: catalog.regions },
  ],
  ["playstation", { playstation: catalog.playstation }],
]) {
  writeFileSync(
    join(output, `data/browse-${platform}.json`),
    JSON.stringify({ schema_version: catalog.schema_version, ...data }),
  );
}
cpSync(join(root, "web/game-art.json"), join(output, "data/game-art.json"));
cpSync(join(root, "web/ps1-art.json"), join(output, "data/ps1-art.json"));
writeFileSync(join(output, ".nojekyll"), "");
mkdirSync(join(output, "licenses"), { recursive: true });
for (const [source, name] of [
  ["LICENSE", "5gensaves.txt"],
  ["LICENSES/A3D-Manager.txt", "A3D-Manager.txt"],
  ["LICENSES/N64GameSaves-metadata.txt", "N64GameSaves-metadata.txt"],
  ["LICENSES/MemCard-Pro-Packs.txt", "MemCard-Pro-Packs.txt"],
  ["LICENSES/fflate.txt", "fflate.txt"],
])
  cpSync(join(root, source), join(output, "licenses", name));

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const template = readFileSync(join(root, "web/game.html"), "utf8");
for (const game of [...catalog.games, ...catalog.playstation.games]) {
  if (!/^[a-z0-9-]+$/.test(game.id)) throw new Error("Unsafe game page ID");
  const folder = join(output, "games", game.id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "index.html"),
    brandLinks(template)
      .replaceAll("__SITE_HEADER__", brandLinks(header))
      .replaceAll("__GAME_TITLE__", escapeHtml(game.title))
      .replaceAll("__GAME_ID__", game.id),
  );
}
for (const save of catalog.saves) {
  for (const download of [
    ...(save.downloads || []),
    ...(save.flashcart_bundle ? [save.flashcart_bundle] : []),
  ]) {
    if (download.delivery === "external") continue;
    if (
      save.distribution.mode !== "bundled" ||
      save.distribution.permission === "not-established" ||
      !save.distribution.evidence_url
    )
      throw new Error("Unauthorized download");
    const source = resolve(root, download.path);
    if (!source.startsWith(root + "/") || !existsSync(source))
      throw new Error("A ready package is missing or unsafe.");
    const destination = join(output, "data", download.path);
    mkdirSync(dirname(destination), { recursive: true });
    cpSync(source, destination);
  }
}
await build({
  entryPoints: [join(root, "web/app.mjs"), join(root, "web/site-shell.mjs")],
  define: { __FIVEGEN_REPOSITORY__: JSON.stringify(repository) },
  outdir: output,
  chunkNames: "chunks/[name]-[hash]",
  splitting: true,
  bundle: true,
  format: "esm",
  target: "es2022",
  minify: true,
  legalComments: "eof",
});

await build({
  entryPoints: [join(root, "web/ps1-zip-worker.mjs")],
  outfile: join(output, "ps1-zip-worker.js"),
  bundle: true,
  format: "iife",
  target: "es2022",
  minify: true,
  legalComments: "eof",
});

await build({
  entryPoints: [join(root, "web/theme.mjs")],
  outfile: join(output, "theme.js"),
  bundle: true,
  format: "iife",
  target: "es2022",
  minify: true,
});

// A new theme or application build should not reuse an older cached asset.
const revision = createHash("sha256")
  .update(
    [
      "app.js",
      "theme.js",
      "styles.css",
      "ps1-zip-worker.js",
      "data/catalog.json",
      "assets/storefront-hardware.webp",
      "site-shell.js",
    ]
      .map((file) => readFileSync(join(output, file)))
      .join(""),
  )
  .digest("hex")
  .slice(0, 12);
for (const file of [
  "index.html",
  "guide.html",
  "credits.html",
  ...[...catalog.games, ...catalog.playstation.games].map(
    (game) => `games/${game.id}/index.html`,
  ),
]) {
  const path = join(output, file);
  writeFileSync(
    path,
    readFileSync(path, "utf8").replace(
      /(src|href)="(app\.js|theme\.js|site-shell\.js|styles\.css|assets\/brand-mark\.svg|assets\/storefront-hardware\.webp)"/g,
      `$1="$2?v=${revision}"`,
    ),
  );
}

if (process.argv.includes("--update-readme")) {
  const path = join(root, "README.md");
  let original = brandLinks(readFileSync(path, "utf8")).replace(
    /https:\/\/grayhex\.github\.io\/(?:Analogue3DSaves|5GenSaves)\//g,
    `https://${repository.split("/")[0]}.github.io/${repository.split("/")[1]}/`,
  );
  original = original.replace(
    /src="web\/assets\/archive-hero\.png(?:\?v=[a-f0-9]+)?"/,
    `src="web/assets/archive-hero.png?v=${createHash("sha256")
      .update(readFileSync(join(root, "web/assets/archive-hero.png")))
      .digest("hex")
      .slice(0, 12)}"`,
  );
  const counts = deviceCounts(catalog.saves);
  const readyGames = catalog.games.filter(
    (game) => game.ready_save_count > 0,
  ).length;
  const tested = catalog.saves.filter(
    (save) => save.compatibility.hardware_tested,
  ).length;
  const statistics = `<!-- catalog-stats:start -->\n**${readyGames} games with downloads · ${counts["analogue3d-memory"]} A3D Memories · ${counts["analogue3d-controller-pak"]} C-Pack · ${counts.summercart64} SC64 · ${counts.everdrive64} ED64**\n\n**PlayStation: ${catalog.playstation.games.length} games · ${catalog.playstation.saves.length} original MCD cards · ${catalog.playstation.saves.filter((s) => s.compatibility.status === "format-validated").length} structurally checked, nonempty cards**\n\nN64 counts show distinct progress variants for each device. ${tested ? `${tested} saves have documented console tests.` : "Console restoration tests are pending."}\n<!-- catalog-stats:end -->`;
  if (
    !original.includes("<!-- catalog-stats:start -->") ||
    !original.includes("<!-- catalog-stats:end -->")
  )
    throw new Error("README catalog statistics markers are missing.");
  writeFileSync(
    path,
    original.replace(
      /<!-- catalog-stats:start -->[\s\S]*?<!-- catalog-stats:end -->/,
      statistics,
    ),
  );
}
console.log(
  `Built ${catalog.games.length} N64 and ${catalog.playstation.games.length} PlayStation game pages.`,
);
