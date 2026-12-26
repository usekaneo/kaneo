import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Footer } from "./footer";
import { Navbar } from "./navbar";
import { BrandHeader } from "./brand-header";

/**
 * Page shell. Index pages pass `header` to get the brand-coloured band; reading pages
 * leave it out and keep a plain top.
 */
export function SitePage({
  children,
  header,
  headerMark,
  className,
}: {
  children: ReactNode;
  header?: ReactNode;
  /** Set to false when page content covers the mark in the band. */
  headerMark?: boolean;
  className?: string;
}) {
  return (
    <>
      {header ? (
        <BrandHeader mark={headerMark}>{header}</BrandHeader>
      ) : (
        <Navbar />
      )}
      <main className={cn("min-h-[50vh]", className)}>{children}</main>
      <Footer />
    </>
  );
}
