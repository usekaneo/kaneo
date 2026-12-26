import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const tones = {
  ink: "bg-ink text-white hover:bg-[#333] focus-visible:outline-ink",
  brand: "bg-brand text-ink hover:bg-[#a9d3ff] focus-visible:outline-brand",
  paper: "bg-white text-ink hover:bg-white/85 focus-visible:outline-white",
  primary:
    "bg-primary text-primary-foreground hover:bg-primary/85 focus-visible:outline-ring",
  outline:
    "border-2 border-current/20 hover:border-current focus-visible:outline-current",
} as const;

/** The site's call-to-action link. Pick the tone for the surface it sits on. */
export function Action({
  tone = "primary",
  size = "lg",
  className,
  children,
  ...props
}: ComponentProps<"a"> & { tone?: keyof typeof tones; size?: "md" | "lg" }) {
  return (
    <a
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl font-semibold transition-[background-color,border-color,scale] duration-150 focus-visible:outline-2 focus-visible:outline-offset-3 motion-safe:active:scale-[0.98]",
        size === "lg" ? "h-13 px-6 text-base" : "h-11 px-4.5 text-[0.9375rem]",
        tones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </a>
  );
}
