import { Section as EmailSection } from "react-email";
import type { ComponentProps } from "react";

type SectionProps = ComponentProps<typeof EmailSection>;

export function Section({ align, style, ...props }: SectionProps) {
  return (
    <EmailSection
      {...props}
      align={align}
      style={{ width: "100%", ...style }}
    />
  );
}
