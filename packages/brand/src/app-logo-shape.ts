export const APP_LOGO_SIZE = 240;
export const APP_LOGO_CORNER = 50;

export const APP_LOGO_EYE_POINTS = {
  left: "101 149 101 162 105 162 105 149 101 149",
  right: "135 149 135 162 139 162 139 149 135 149",
} as const;

export const APP_LOGO_EYE_COLOR = "#151515";

const SKIN =
  "M50 8.5C61 8.5 67 16 70 27C73 39 87 47 87 65C87 82 71 91.5 50 91.5C29 91.5 13 82 13 65C13 47 27 39 30 27C33 16 39 8.5 50 8.5Z";
const FLESH =
  "M50 15C57 15 61 21 63.5 31C66 43 79.5 50 79.5 65C79.5 78.5 66 85.5 50 85.5C34 85.5 20.5 78.5 20.5 65C20.5 50 34 43 36.5 31C39 21 43 15 50 15Z";
const CAT =
  "M50 49.5C53 49.5 56 50 58.5 51L65 43.5C67 41.5 69.5 42.5 69.6 45.2L70.4 57C71.6 59.5 72 62 72 65C72 76 62.5 81.5 50 81.5C37.5 81.5 28 76 28 65C28 62 28.4 59.5 29.6 57L30.4 45.2C30.5 42.5 33 41.5 35 43.5L41.5 51C44 50 47 49.5 50 49.5Z";

const HIDDEN_EYES = { x: 50, y: 66, spacing: 10, scale: 0.6 } as const;
const CAT_EYES = { x: 50, y: 64.8, spacing: 14.4, scale: 1 } as const;

const layer = <Eyes extends typeof HIDDEN_EYES | typeof CAT_EYES>(id: string, name: string, path: string, eyes: Eyes) =>
  ({ version: 1, id, name, body: { path }, eyes }) as const;

export const APP_LOGO_LAYERS = [
  { definition: layer("avocado-skin", "Avocado", SKIN, HIDDEN_EYES), color: null, depth: 6 },
  { definition: layer("avocado-flesh", "Avocado flesh", FLESH, HIDDEN_EYES), color: "#e6ec8c", depth: 3 },
  { definition: layer("cat", "Cat", CAT, CAT_EYES), color: "#f5a623", depth: 9 },
] as const;

const enlarge = (path: string) => path.replace(/[\d.]+/gu, (value) => String(+(Number(value) * 2.4).toFixed(2)));

export const APP_LOGO_BODY = { path: enlarge(SKIN) } as const;
export const APP_LOGO_CAT = enlarge(CAT);

export function appLogoBody(color: string): string {
  return APP_LOGO_LAYERS.map(
    (item) => `<path d="${enlarge(item.definition.body.path)}" fill="${item.color ?? color}"/>`,
  ).join("");
}

export function appLogoSvg(color: string): string {
  const eyes = Object.values(APP_LOGO_EYE_POINTS).map((points) => `<polyline points="${points}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${APP_LOGO_SIZE} ${APP_LOGO_SIZE}" aria-hidden="true">${appLogoBody(color)}<g fill="none" stroke="${APP_LOGO_EYE_COLOR}" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round">${eyes.join("")}</g></svg>`;
}
