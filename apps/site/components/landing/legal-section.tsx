import type { ReactNode } from "react";

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-3 border-t border-border/50 py-10 md:grid-cols-[260px_1fr] md:gap-10">
      <h2 className="font-medium text-base">{title}</h2>
      <div className="space-y-4 text-foreground/85 text-sm leading-relaxed">
        {children}
      </div>
    </section>
  );
}
