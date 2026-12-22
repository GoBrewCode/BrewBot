import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  APP_LOGO_BODY,
  APP_LOGO_CORNER,
  APP_LOGO_EYE_POINTS,
  APP_LOGO_HAIR,
  APP_LOGO_SIZE,
} from "@brewbot/brand/app-logo-shape";
import {
  APP_LOGO_COLOR_HEX,
  APP_LOGO_COLORS,
  DEFAULT_APP_LOGO_COLOR,
  DEFAULT_APP_LOGO_EYE_HEX,
} from "@brewbot/contracts/app-logo-color";
import { createBrewBotLogger } from "@brewbot/logging";
import sharp from "sharp";

// Draws every desktop icon from the logo shape. Run on macOS: iconutil makes the .icns file.
const logger = createBrewBotLogger("generate-app-icons");
const BUILD = resolve(import.meta.dirname, "../build");
const ICON_SIZE = 1600;
const TILE_RATIO = 824 / 1024;
const ICO_SIZES = [16, 24, 32, 48, 64, 256] as const;
const ICONSET_SIZES = [16, 32, 128, 256, 512] as const;
const VARIANTS = {
  production: APP_LOGO_COLOR_HEX[DEFAULT_APP_LOGO_COLOR],
  dev: "#e3b866",
  preview: "#61c985",
} as const;

const paths = (layers: readonly { path: string; fill: string }[]) =>
  layers.map((layer) => `<path d="${layer.path}" fill="${layer.fill}"/>`).join("");
const eyes = (stroke: string) =>
  `<g fill="none" stroke="${stroke}" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round">${Object.values(
    APP_LOGO_EYE_POINTS,
  )
    .map((points) => `<polyline points="${points}"/>`)
    .join("")}</g>`;

function logoSvg(background: string, size: number): string {
  const tile = `width="${APP_LOGO_SIZE}" height="${APP_LOGO_SIZE}" rx="${APP_LOGO_CORNER}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${APP_LOGO_SIZE} ${APP_LOGO_SIZE}" width="${size}" height="${size}"><title>BrewBot</title><defs><clipPath id="tile"><rect ${tile}/></clipPath></defs><g clip-path="url(#tile)"><rect ${tile} fill="${background}"/>${paths(APP_LOGO_BODY)}${eyes(DEFAULT_APP_LOGO_EYE_HEX)}${paths([APP_LOGO_HAIR])}</g></svg>`;
}

const png = (background: string, size: number) =>
  sharp(Buffer.from(logoSvg(background, size)))
    .png()
    .toBuffer();

async function safeAreaPng(background: string, size: number): Promise<Buffer> {
  const tile = Math.round(size * TILE_RATIO);
  const before = Math.floor((size - tile) / 2);
  const after = size - tile - before;
  return sharp(await png(background, tile))
    .extend({ top: before, left: before, bottom: after, right: after, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

async function ico(background: string): Promise<Buffer> {
  const images = await Promise.all(ICO_SIZES.map((size) => png(background, size)));
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((image, index) => {
    const entry = 6 + 16 * index;
    const size = (ICO_SIZES[index] ?? 0) % 256;
    header.set([size, size, 0, 0, 1, 0, 32, 0], entry);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  return Buffer.concat([header, ...images]);
}

async function writeIcns(background: string, output: string): Promise<void> {
  const work = await mkdtemp(join(tmpdir(), "brewbot-icons-"));
  try {
    const iconset = join(work, "icon.iconset");
    await mkdir(iconset);
    for (const size of ICONSET_SIZES) {
      await writeFile(join(iconset, `icon_${size}x${size}.png`), await safeAreaPng(background, size));
      await writeFile(join(iconset, `icon_${size}x${size}@2x.png`), await safeAreaPng(background, size * 2));
    }
    execFileSync("iconutil", ["--convert", "icns", "--output", output, iconset]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

// macOS tints the menu bar icon, so only its alpha counts: a solid figure with the eyes cut out.
async function writeTrayIcons(): Promise<void> {
  const figure = paths([...APP_LOGO_BODY, APP_LOGO_HAIR].map((layer) => ({ ...layer, fill: "#fff" })));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 ${APP_LOGO_SIZE} ${APP_LOGO_SIZE}"><title>BrewBot menu bar icon</title><mask id="figure">${figure}${eyes("#000").replace('"9.5"', '"18"')}</mask><rect width="${APP_LOGO_SIZE}" height="${APP_LOGO_SIZE}" mask="url(#figure)"/></svg>`;
  const tray = join(BUILD, "macos/tray");
  await writeFile(join(tray, "tray-template.svg"), `${svg}\n`);
  await sharp(Buffer.from(svg)).resize(18).png().toFile(join(tray, "trayTemplate.png"));
  await sharp(Buffer.from(svg), { density: 144 }).resize(36).png().toFile(join(tray, "trayTemplate@2x.png"));
}

for (const [variant, background] of Object.entries(VARIANTS)) {
  await writeFile(join(BUILD, `icon-${variant}.png`), await png(background, ICON_SIZE));
  await writeFile(join(BUILD, `icon-${variant}-macos-safe-area.png`), await safeAreaPng(background, ICON_SIZE));
  await writeFile(join(BUILD, `icon-${variant}.ico`), await ico(background));
}
for (const color of APP_LOGO_COLORS) {
  if (color === DEFAULT_APP_LOGO_COLOR) continue;
  const background = APP_LOGO_COLOR_HEX[color];
  await writeFile(join(BUILD, `logo-colors/icon-${color}.png`), await png(background, ICON_SIZE));
  await writeFile(
    join(BUILD, `logo-colors/icon-${color}-macos-safe-area.png`),
    await safeAreaPng(background, ICON_SIZE),
  );
}
await writeFile(join(BUILD, "icon.svg"), `${logoSvg(VARIANTS.production, 1024)}\n`);
await writeFile(join(BUILD, "icon.ico"), await ico(VARIANTS.production));
await writeIcns(VARIANTS.production, join(BUILD, "icon-production.icns"));
await writeTrayIcons();
logger.info("Wrote the BrewBot icons to build/.");
