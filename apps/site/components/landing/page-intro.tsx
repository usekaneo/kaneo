import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageIntro({
  eyebrow,
  title,
  description,
  children,
  size = "lg",
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  size?: "lg" | "xl";
}) {
  return (
    <header className="max-w-3xl">
      {eyebrow ? (
        <div className="mb-5 font-semibold text-[0.9375rem] opacity-70">
          {eyebrow}
        </div>
      ) : null}
      <h1
        className={cn("display", size === "xl" ? "display-xl" : "display-lg")}
      >
        {title}
      </h1>
      {description ? (
        <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed opacity-80 md:text-xl">
          {description}
        </p>
      ) : null}
      {children}
    </header>
  );
}
