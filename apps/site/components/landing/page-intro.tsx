import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageIntro({
  eyebrow,
  title,
  description,
  children,
  className,
  align = "start",
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  align?: "start" | "center";
}) {
  return (
    <header
      className={cn(
        "max-w-4xl",
        align === "center" && "mx-auto text-center",
        className,
      )}
    >
      {eyebrow ? (
        <div className="mb-4 text-sm font-semibold text-muted-foreground">
          {eyebrow}
        </div>
      ) : null}
      <h1 className="text-balance text-[clamp(2.375rem,4.8vw,3.5rem)] font-semibold leading-[1.08] tracking-[-0.045em]">
        {title}
      </h1>
      {description ? (
        <p
          className={cn(
            "mt-4 max-w-xl text-pretty text-base leading-[1.65] text-muted-foreground md:text-lg",
            align === "center" && "mx-auto",
          )}
        >
          {description}
        </p>
      ) : null}
      {children}
    </header>
  );
}
