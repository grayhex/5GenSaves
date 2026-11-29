import { build } from "esbuild";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "_site");
const catalog = JSON.parse(readFileSync(join(root, "catalog.json"), "utf8"));
if (catalog.schema_version !== 2)
  throw new Error("The player archive requires catalog schema v2.");
rmSync(output, { recursive: true, force: true });
mkdirSync(join(output, "data"), { recursive: true });
for (const file of ["index.html", "styles.css", "guide.html", "credits.html"])
  cpSync(join(root, "web", file), join(output, file));
cpSync(join(root, "web/assets"), join(output, "assets"), { recursive: true });
cpSync(join(root, "catalog.json"), join(output, "data/catalog.json"));
cpSync(join(root, "web/game-art.json"), join(output, "data/game-art.json"));
writeFileSync(join(output, ".nojekyll"), "");
mkdirSync(join(output, "licenses"), { recursive: true });
for (const [source, name] of [
  ["node_modules/@noble/ciphers/LICENSE", "noble-ciphers.txt"],
  ["node_modules/@noble/hashes/LICENSE", "noble-hashes.txt"],
  ["node_modules/fflate/LICENSE", "fflate.txt"],
  ["LICENSE", "analogue3dsaves.txt"],
  ["LICENSES/A3D-Manager.txt", "A3D-Manager.txt"],
])
  cpSync(join(root, source), join(output, "licenses", name));

for (const save of catalog.saves.filter(
  (item) => item.distribution.mode === "bundled",
)) {
  const source = resolve(root, save.artifact.path);
  if (!source.startsWith(root + "/") || !existsSync(source))
    throw new Error("A bundled save path is missing or unsafe.");
  const destination = join(output, "data", save.artifact.path);
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination);
}
await build({
  entryPoints: [join(root, "web/app.mjs")],
  outfile: join(output, "app.js"),
  bundle: true,
  format: "esm",
  target: "es2022",
  minify: true,
  legalComments: "eof",
});

// A small original raster monogram for browser tabs.
const crc32 = (data) => {
  let crc = 0xffffffff;
  for (const value of data) {
    crc ^= value;
    for (let i = 0; i < 8; i += 1)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
};
const rows = [
  "011001110",
  "100100001",
  "100100001",
  "111100110",
  "100100001",
  "100100001",
  "100101110",
];
const pixels = Buffer.alloc(32 * (32 * 4 + 1));
for (let y = 0; y < 32; y += 1) {
  for (let x = 0; x < 32; x += 1) {
    const sx = Math.floor((x - 7) / 2);
    const sy = Math.floor((y - 9) / 2);
    const active =
      sx >= 0 && sx < 9 && sy >= 0 && sy < 7 && rows[sy][sx] === "1";
    pixels.set(
      active ? [213, 231, 187, 255] : [32, 37, 34, 255],
      y * 129 + 1 + x * 4,
    );
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(32);
ihdr.writeUInt32BE(32, 4);
ihdr[8] = 8;
ihdr[9] = 6;
writeFileSync(
  join(output, "assets/favicon.png"),
  Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]),
);

if (process.argv.includes("--update-readme")) {
  const path = join(root, "README.md");
  const original = readFileSync(path, "utf8");
  const sd = catalog.saves.filter(
    (save) => save.type !== "cartridge-save",
  ).length;
  const hardware = catalog.saves.filter(
    (save) => save.type === "cartridge-save",
  ).length;
  const tested = catalog.saves.filter(
    (save) =>
      save.compatibility.status === "hardware-verified" &&
      save.compatibility.hardware_tested,
  ).length;
  const games = new Set(catalog.saves.map((save) => save.game)).size;
  const statistics = `<!-- catalog-stats:start -->\n**${games} games · ${catalog.saves.length} saves · ${sd} SD-card saves · ${hardware} hardware-assisted saves**\n\n${tested ? `${tested} saves have documented Analogue 3D hardware tests.` : "Console testing is pending for all current saves. Progress descriptions come from their source authors."}\n<!-- catalog-stats:end -->`;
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
  `Built the player archive from ${catalog.saves.length} catalog entries.`,
);
