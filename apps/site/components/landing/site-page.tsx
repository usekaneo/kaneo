import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Footer } from "./footer";
import { Navbar } from "./navbar";

export function SitePage({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <>
      <Navbar />
      <main className={cn("min-h-[60vh]", className)}>{children}</main>
      <Footer />
    </>
  );
}
