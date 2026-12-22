export const APP_LOGO_SIZE = 240;
export const APP_LOGO_CORNER = 50;

export const APP_LOGO_EYE_POINTS = {
  left: "94 120 94 138 98 138 98 120 94 120",
  right: "142 120 142 138 146 138 146 120 142 120",
} as const;

export interface AppLogoLayer {
  path: string;
  fill: string;
}

/** The BrewBot figure, back to front. The eyes go between the two lists, so they slide under the fringe. */
export const APP_LOGO_BODY: readonly AppLogoLayer[] = [
  { path: "M28 240C29 207 47 186 82 180L95 168H145L158 180C193 186 211 207 212 240Z", fill: "#84adde" },
  {
    path: "M66 186C60 203 58 222 58 240H76C76 220 78 203 84 181ZM174 186C180 203 182 222 182 240H164C164 220 162 203 156 181Z",
    fill: "#24272e",
  },
  { path: "M96 168H144L120 210Z", fill: "#d5dfec" },
  { path: "M118 208H122V240H118Z", fill: "#5f8cc4" },
  {
    path: "M120 52C165 52 190 80 190 118C190 156 163 180 120 180C77 180 50 156 50 118C50 80 75 52 120 52Z",
    fill: "#fefdff",
  },
];

export const APP_LOGO_HAIR: AppLogoLayer = {
  path: "M47 126C38 78 60 34 112 30C130 24 152 28 168 42C194 56 202 92 193 126C188 117 185 108 183 98L172 106L166 92L152 105L143 91L126 105L117 91L101 105L92 91L77 106L69 94C64 104 56 114 47 126Z",
  fill: "#16181d",
};
