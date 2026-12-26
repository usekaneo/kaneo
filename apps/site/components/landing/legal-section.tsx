import type { ReactNode } from "react";

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-4 border-t py-10 md:grid-cols-[1fr_1.9fr] md:gap-16">
      <h2 className="display display-sm">{title}</h2>
      <div className="max-w-2xl space-y-4 text-foreground/80 leading-relaxed">
        {children}
      </div>
    </section>
  );
}
