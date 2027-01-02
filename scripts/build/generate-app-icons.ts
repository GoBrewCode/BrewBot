import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  APP_LOGO_BODY,
  APP_LOGO_CAT,
  APP_LOGO_EYE_POINTS,
  APP_LOGO_LAYERS,
  APP_LOGO_SIZE,
  appLogoSvg,
} from "@brewbot/brand/app-logo-shape";
import { APP_LOGO_COLOR_HEX, APP_LOGO_COLORS, DEFAULT_APP_LOGO_COLOR } from "@brewbot/contracts/app-logo-color";
import { createBrewBotLogger } from "@brewbot/logging";
import { chromium } from "playwright-core";
import sharp from "sharp";

// Draws every app icon from the logo shape, with the fur of the bots. Run on macOS with Chrome: iconutil makes the .icns file.
const logger = createBrewBotLogger("generate-app-icons");
const BUILD = resolve(import.meta.dirname, "../../build");
const ICON_SIZE = 1600;
const TILE_RATIO = 824 / 1024;
const ICO_SIZES = [16, 24, 32, 48, 64, 256] as const;
const ICONSET_SIZES = [16, 32, 128, 256, 512] as const;
const VARIANTS = {
  production: APP_LOGO_COLOR_HEX[DEFAULT_APP_LOGO_COLOR],
  dev: APP_LOGO_COLOR_HEX[DEFAULT_APP_LOGO_COLOR],
  preview: APP_LOGO_COLOR_HEX[DEFAULT_APP_LOGO_COLOR],
} as const;

const figure = `<path d="${APP_LOGO_BODY.path}" fill="#fff"/><path d="${APP_LOGO_CAT}" fill="#000"/><g fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">${Object.values(
  APP_LOGO_EYE_POINTS,
)
  .map((points) => `<polyline points="${points}"/>`)
  .join("")}</g>`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: ICON_SIZE, height: ICON_SIZE } });
const bundle = await Bun.build({
  entrypoints: [join(import.meta.dirname, "../e2e/mobile/app-icon-page.ts")],
  target: "browser",
});
const pageScript = (await bundle.outputs[0]?.text()) ?? "";

async function drawLogo(color: string): Promise<Buffer> {
  await page.setContent(
    `<style>.app-logo-layer{position:absolute;inset:0}.app-logo-layer:last-of-type{filter:drop-shadow(0 14px 16px #1d2a0a88)}</style><body data-color="${color}">`,
  );
  await page.addScriptTag({ content: pageScript, type: "module" });
  await page.waitForFunction((count) => document.querySelectorAll("canvas").length === count, APP_LOGO_LAYERS.length);
  return page.screenshot({ omitBackground: true });
}

const logos = new Map<string, Buffer>();
for (const color of Object.values(APP_LOGO_COLOR_HEX)) logos.set(color, await drawLogo(color));
await browser.close();

const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const tileSvg = (size: number, radius: number) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${APP_LOGO_SIZE} ${APP_LOGO_SIZE}" width="${size}" height="${size}"><defs><clipPath id="tile"><rect width="${APP_LOGO_SIZE}" height="${APP_LOGO_SIZE}" rx="${radius}"/></clipPath><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd36b"/><stop offset="1" stop-color="#f0772f"/></linearGradient><radialGradient id="floor"><stop offset="0" stop-color="#5a1f08" stop-opacity=".6"/><stop offset="1" stop-color="#5a1f08" stop-opacity="0"/></radialGradient></defs><g clip-path="url(#tile)"><rect width="${APP_LOGO_SIZE}" height="${APP_LOGO_SIZE}" fill="url(#sky)"/><circle cx="120" cy="112" r="98" fill="#fff3b0" opacity=".55"/><ellipse cx="50" cy="256" rx="170" ry="70" fill="#d95f22"/><ellipse cx="200" cy="262" rx="160" ry="70" fill="#c44e1b"/><ellipse cx="120" cy="212" rx="80" ry="13" fill="url(#floor)"/></g></svg>`,
  );

const plainTile = (size: number) => sharp(tileSvg(size, 0)).png().toBuffer();

async function avocado(color: string, size: number, scale: number): Promise<Buffer> {
  const inner = Math.round(size * scale);
  const before = Math.floor((size - inner) / 2);
  const after = size - inner - before;
  return sharp(logos.get(color))
    .resize(inner)
    .extend({ top: before, left: before, bottom: after, right: after, background: CLEAR })
    .png()
    .toBuffer();
}

const icon = async (color: string, size: number, radius: number) =>
  sharp(tileSvg(size, radius))
    .composite([{ input: await avocado(color, size, 0.98) }])
    .png()
    .toBuffer();

const png = (color: string, size: number) => icon(color, size, 54);

async function safeAreaPng(background: string, size: number): Promise<Buffer> {
  const tile = Math.round(size * TILE_RATIO);
  const before = Math.floor((size - tile) / 2);
  const after = size - tile - before;
  return sharp(await png(background, tile))
    .extend({ top: before, left: before, bottom: after, right: after, background: CLEAR })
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

// macOS tints the menu bar icon, so only its alpha counts: the avocado with the cat cut out.
async function writeTrayIcons(): Promise<void> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 ${APP_LOGO_SIZE} ${APP_LOGO_SIZE}"><title>BrewBot menu bar icon</title><mask id="figure">${figure}</mask><rect width="${APP_LOGO_SIZE}" height="${APP_LOGO_SIZE}" mask="url(#figure)"/></svg>`;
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
await writeFile(join(BUILD, "icon.svg"), `${appLogoSvg(VARIANTS.production)}\n`);
await writeFile(join(BUILD, "icon.ico"), await ico(VARIANTS.production));
await writeIcns(VARIANTS.production, join(BUILD, "icon-production.icns"));
await writeTrayIcons();

const SKIN = VARIANTS.production;
const REPOSITORY = resolve(BUILD, "..");
const save = (file: string, image: Buffer) => writeFile(join(REPOSITORY, file), image);
const silhouette = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${APP_LOGO_SIZE} ${APP_LOGO_SIZE}" width="96" height="96"><mask id="figure">${figure}</mask><rect width="240" height="240" fill="#fff" mask="url(#figure)"/></svg>`;
const wear = "apps/mobile/wear/src/main/res";

for (const [file, size] of [
  ["apps/auth-api/public/apple-touch-icon.png", 180],
  ["apps/auth-api/public/icon-192x192.png", 192],
  ["apps/auth-api/public/icon-512x512.png", 512],
  ["apps/mobile/assets/icons/app-icon.png", 1024],
] as const)
  await save(file, await icon(SKIN, size, 0));
for (const [file, size] of [
  ["apps/auth-api/public/favicon-32x32.png", 32],
  ["apps/browser-extension/public/icons/icon-16.png", 16],
  ["apps/browser-extension/public/icons/icon-32.png", 32],
  ["apps/browser-extension/public/icons/icon-48.png", 48],
  ["apps/browser-extension/public/icons/icon-128.png", 128],
  ["docs/store-assets/chrome-web-store/store-icon-128.png", 128],
  [`${wear}/mipmap-mdpi/ic_launcher.png`, 48],
  [`${wear}/mipmap-hdpi/ic_launcher.png`, 72],
  [`${wear}/mipmap-xhdpi/ic_launcher.png`, 96],
  [`${wear}/mipmap-xxhdpi/ic_launcher.png`, 144],
  [`${wear}/mipmap-xxxhdpi/ic_launcher.png`, 192],
  ["src/renderer/src/assets/brewbot-logo-production.png", ICON_SIZE],
  ["src/renderer/src/assets/brewbot-logo-dev.png", ICON_SIZE],
  ["src/renderer/src/assets/brewbot-logo-preview.png", ICON_SIZE],
] as const)
  await save(file, await png(SKIN, size));
await writeFile(join(REPOSITORY, "apps/auth-api/public/favicon.ico"), await ico(SKIN));
await save("apps/mobile/assets/icons/android-adaptive-background.png", await plainTile(1024));
await save("apps/mobile/assets/icons/android-adaptive-eyes.png", await avocado(SKIN, 1024, 0.58));
await save("apps/mobile/assets/icons/app-icon.icon/Assets/avocado.png", await avocado(SKIN, 1024, 0.94));
await save("apps/mobile/assets/icons/notification-icon.png", await sharp(Buffer.from(silhouette)).png().toBuffer());
await save("apps/mobile/assets/splash/eyes.png", await avocado(SKIN, 960, 0.9));
for (const [file, ink, width, height] of [
  ["apps/auth-api/public/email/logo-felt-dark.png", "#151515", 284, 66],
  ["apps/auth-api/public/email/logo-felt-light.png", "#ffffff", 284, 67],
  ["scripts/hosting/desktop/openbot-logo.png", "#ffffff", 300, 57],
] as const) {
  const name = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><title>BrewBot</title><text x="${height + 14}" y="${height * 0.7}" font-family="Helvetica Neue, Arial, sans-serif" font-size="${height * 0.62}" fill="${ink}">Brew<tspan font-weight="700">Bot</tspan></text></svg>`;
  const mark = await png(SKIN, height);
  await sharp(Buffer.from(name))
    .composite([{ input: mark, left: 0, top: 0 }])
    .png()
    .toFile(join(REPOSITORY, file));
}
await writeFile(join(REPOSITORY, "src/renderer/src/assets/felt-card/brewbot-mark.svg"), `${appLogoSvg(SKIN)}\n`);
logger.info("Wrote the BrewBot icons.");
