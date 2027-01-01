import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export function isPathInside(root: string, target: string): boolean {
  const path = relative(root, target);
  return path === "" || (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}

export function overlapsPath(folder: string, other: string): boolean {
  const resolved = realPath(folder);
  const otherReal = realPath(other);
  return isPathInside(resolved, otherReal) || isPathInside(otherReal, resolved);
}

function realPath(path: string): string {
  const target = resolve(path);
  let existing = target;
  const missing: string[] = [];
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return target;
    missing.unshift(basename(existing));
    existing = parent;
  }
  return join(realpathSync(existing), ...missing);
}
