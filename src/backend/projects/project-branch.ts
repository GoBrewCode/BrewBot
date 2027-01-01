const FORBIDDEN = ["..", "~", "^", ":", "?", "*", "[", "\\", "@{"];

export function isBranchNameSyntaxValid(name: string): boolean {
  if (name.length === 0 || name.length > 255) return false;
  if (name.startsWith("-") || name.startsWith("/") || name === "@") return false;
  if (name.endsWith("/") || name.endsWith(".") || name.endsWith(".lock")) return false;
  if (name.includes("//")) return false;
  if (FORBIDDEN.some((part) => name.includes(part))) return false;
  for (const char of name) {
    const code = char.charCodeAt(0);
    if (code <= 0x20 || code === 0x7f) return false;
  }
  return true;
}
