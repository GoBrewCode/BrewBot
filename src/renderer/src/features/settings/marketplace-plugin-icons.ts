import { GITHUB_MARK_PATH } from "@brewbot/brand/connector-mark-shape";

const icon = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

export const PLUGIN_ICONS: Readonly<Record<string, string>> = {
  github: icon(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 36 36"><path fill="#181717" d="M-6-6h36v36H-6z"/><path fill="#fff" d="${GITHUB_MARK_PATH}"/></svg>`,
  ),
  tfs: icon(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-32 -32 192 192"><path fill="#fff" d="M-32-32h192v192H-32z"/><path fill="#0078d4" d="M120.89 28.445v69.262l-28.445 23.324-44.09-16.07v15.93L23.395 88.25l72.746 5.688V31.574ZM96.64 31.93 55.82 7.11v16.285L18.348 34.418 7.109 48.852v32.785l16.075 7.11V46.718Zm0 0"/></svg>',
  ),
};
