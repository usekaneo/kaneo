import { Text, type TextProps, type TextStyle } from "react-native";

import { font, useColors } from "@/theme";

type Variant =
  | "title" // 28 screen titles
  | "h2" // 24 task title
  | "h3" // 18 sheet titles
  | "section" // 15 semibold section headers
  | "card" // 16 card titles
  | "body" // 15 rows and inputs
  | "bodySm" // 14
  | "meta" // 13
  | "caption" // 12
  | "micro" // 11
  | "mono" // 11 task ids
  | "monoMd"; // 13

type Tone =
  | "ink"
  | "ink2"
  | "body"
  | "muted"
  | "faint"
  | "placeholder"
  | "danger"
  | "link";

const variants: Record<Variant, TextStyle> = {
  title: {
    fontFamily: font.semibold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.56,
  },
  h2: {
    fontFamily: font.semibold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.48,
  },
  h3: {
    fontFamily: font.semibold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.18,
  },
  section: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20 },
  card: {
    fontFamily: font.medium,
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.16,
  },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 20 },
  bodySm: { fontFamily: font.regular, fontSize: 14, lineHeight: 18 },
  meta: { fontFamily: font.regular, fontSize: 13, lineHeight: 16 },
  caption: { fontFamily: font.regular, fontSize: 12, lineHeight: 16 },
  micro: { fontFamily: font.medium, fontSize: 11, lineHeight: 14 },
  mono: { fontFamily: font.mono, fontSize: 11, lineHeight: 14 },
  monoMd: { fontFamily: font.mono, fontSize: 13, lineHeight: 18 },
};

type TxtProps = TextProps & {
  variant?: Variant;
  tone?: Tone;
  weight?: "regular" | "medium" | "semibold";
  color?: string;
  center?: boolean;
  strike?: boolean;
};

export function Txt({
  variant = "body",
  tone = "ink",
  weight,
  color,
  center,
  strike,
  style,
  ...rest
}: TxtProps) {
  const c = useColors();
  const isMono = variant === "mono" || variant === "monoMd";
  return (
    <Text
      {...rest}
      style={[
        variants[variant],
        { color: color ?? c[tone] },
        weight && !isMono ? { fontFamily: font[weight] } : null,
        center ? { textAlign: "center" } : null,
        strike ? { textDecorationLine: "line-through" } : null,
        style,
      ]}
    />
  );
}
