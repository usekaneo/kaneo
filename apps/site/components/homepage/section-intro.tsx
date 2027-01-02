import type { ReactNode } from "react";

export function SectionIntro({
  id,
  title,
  children,
}: {
  id: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr] lg:items-end lg:gap-16">
      <h2 className="display display-lg" id={id}>
        {title}
      </h2>
      {children ? (
        <p className="max-w-lg text-pretty text-lg text-muted-foreground leading-relaxed lg:pb-1">
          {children}
        </p>
      ) : null}
    </div>
  );
}
