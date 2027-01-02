import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TextLink } from "./text-link";

export function PageSection({
  id,
  title,
  description,
  link,
  tone = "plain",
  className,
  children,
}: {
  id?: string;
  title?: ReactNode;
  description?: ReactNode;
  link?: { href: string; label: string };
  tone?: "plain" | "fog" | "ink";
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "py-16 md:py-24",
        // Cards on a tinted section use the page color so they still stand out.
        tone === "fog" && "bg-fog [--tile:var(--background)]",
        tone === "ink" && "bg-ink text-white",
      )}
    >
      <div className={cn("wrap", className)}>
        {title ? (
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-4 md:mb-12">
            <div className="max-w-2xl">
              <h2
                className="display scroll-mt-10 text-[clamp(1.75rem,3.2vw,2.75rem)] leading-[1.03]"
                id={id}
              >
                {title}
              </h2>
              {description ? (
                <p className="mt-4 text-pretty text-lg text-muted-foreground leading-relaxed">
                  {description}
                </p>
              ) : null}
            </div>
            {link ? <TextLink href={link.href}>{link.label}</TextLink> : null}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}
