import type { ReactNode } from "react";
import { KaneoMark } from "@/components/brand/kaneo-mark";
import { Navbar } from "./navbar";

export function BrandHeader({
  children,
  mark = true,
}: {
  children: ReactNode;
  mark?: boolean;
}) {
  return (
    <div className="relative overflow-hidden bg-brand text-ink">
      {mark ? (
        <KaneoMark className="-bottom-40 pointer-events-none absolute right-[max(1rem,calc(50%-41.25rem))] size-[27rem] max-lg:hidden" />
      ) : null}
      <Navbar onBrand />
      <div className="wrap relative pt-10 pb-14 md:pt-16 md:pb-24">
        {children}
      </div>
    </div>
  );
}
