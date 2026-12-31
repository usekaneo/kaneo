const namedColorToHex = new Map([
  ["red", "EF4444"],
  ["orange", "F97316"],
  ["amber", "F59E0B"],
  ["yellow", "EAB308"],
  ["lime", "84CC16"],
  ["green", "22C55E"],
  ["emerald", "10B981"],
  ["teal", "14B8A6"],
  ["cyan", "0092B8"],
  ["sky", "00A6F4"],
  ["blue", "155DFC"],
  ["indigo", "6366F1"],
  ["violet", "8B5CF6"],
  ["purple", "A855F7"],
  ["fuchsia", "C800DE"],
  ["pink", "EC4899"],
  ["rose", "F43F5E"],
  ["gray", "6B7280"],
  ["slate", "64748B"],
  ["zinc", "71717A"],
  ["neutral", "737373"],
  ["stone", "78716C"],
]);

export function toHexColor(color: string): string {
  const lower = color.toLowerCase().replace(/^#/, "");
  const named = namedColorToHex.get(lower);
  if (named) return named;
  if (/^[0-9a-f]{6}$/.test(lower)) {
    return lower;
  }
  if (/^[0-9a-f]{3}$/.test(lower)) {
    const [r, g, b] = lower.split("");
    return `${r}${r}${g}${g}${b}${b}`;
  }
  return "6B7280";
}

const labelColors = new Map([
  ["priority:low", "0EA5E9"],
  ["priority:medium", "EAB308"],
  ["priority:high", "F97316"],
  ["priority:urgent", "EF4444"],
  ["status:to-do", "6B7280"],
  ["status:in-progress", "3B82F6"],
  ["status:in-review", "8B5CF6"],
  ["status:done", "10B981"],
  ["status:planned", "8B5CF6"],
  ["status:archived", "6B7280"],
]);

export function getLabelColor(labelName: string): string {
  return labelColors.get(labelName) ?? "6B7280";
}
