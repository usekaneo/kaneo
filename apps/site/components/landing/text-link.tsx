import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** An inline link with the brand-coloured underline. */
export function TextLink({
  className,
  children,
  ...props
}: ComponentProps<"a">) {
  return (
    <a
      className={cn(
        "rounded-sm font-semibold underline decoration-2 decoration-brand underline-offset-4 transition-colors hover:decoration-current focus-visible:outline-2 focus-visible:outline-current focus-visible:outline-offset-4",
        className,
      )}
      {...props}
    >
      {children}
    </a>
  );
}
