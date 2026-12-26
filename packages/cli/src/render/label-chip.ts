import { labelColorHex } from "../labels/label-colors.js";
import type { ColorLevel } from "./capabilities.js";
import type { Segment } from "./cell.js";
import { foreground, type Style } from "./theme.js";
import type { Ui } from "./ui.js";

function hexToRgb(hex: string) {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const;
}

function labelStyle(level: ColorLevel, color: string): Style {
  return foreground({ rgb: hexToRgb(labelColorHex(color)) }, level);
}

export function labelChipSegment(ui: Ui, color: string): Segment {
  return { text: ui.glyphs.dot, style: labelStyle(ui.caps.color, color) };
}

export function labelChip(ui: Ui, color: string): string {
  return labelStyle(ui.caps.color, color)(ui.glyphs.dot);
}
