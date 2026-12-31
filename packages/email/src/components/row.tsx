import { Row as EmailRow } from "react-email";
import type { ComponentProps } from "react";

type RowProps = ComponentProps<typeof EmailRow>;

export function Row({ align, style, ...props }: RowProps) {
  return (
    <EmailRow {...props} align={align} style={{ width: "100%", ...style }} />
  );
}
