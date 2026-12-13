"use client";

import { Menu, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { landing } from "@/lib/landing";
import { cloudSignIn, roadmap } from "@/lib/site-links";
import { cn } from "@/lib/utils";

const { navigation, homepage } = landing;
const resourceLinks = [
  { href: "/guides", label: navigation.guides },
  { href: "/alternatives", label: navigation.comparisons },
  { href: roadmap, label: navigation.roadmap },
];

export function MobileNavigation({
  links,
  overSky,
}: {
  links: { href: string; label: string }[];
  overSky: boolean;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={navigation.menu}
        render={
          <Button
            className={cn(
              "size-11 rounded-full lg:hidden",
              overSky &&
                "text-white hover:bg-white/15 hover:text-white focus-visible:ring-white",
            )}
            size="icon"
            variant="ghost"
          />
        }
      >
        <Menu className="size-5" aria-hidden="true" />
      </SheetTrigger>
      <SheetPopup
        side="top"
        showCloseButton={false}
        className="max-h-dvh overflow-y-auto bg-brand-navy text-white motion-reduce:transition-none"
      >
        <SheetTitle className="sr-only">{navigation.menu}</SheetTitle>
        <div className="flex items-center justify-between border-b border-white/15 px-6 py-4">
          <a href="/" aria-label={navigation.home}>
            <Image
              src="/logo-light.svg"
              alt=""
              width={450}
              height={104}
              className="h-auto w-[108px]"
            />
          </a>
          <SheetClose
            aria-label={navigation.closeMenu}
            render={
              <Button
                className="size-11 rounded-full text-white hover:bg-white/15 hover:text-white focus-visible:ring-white"
                size="icon"
                variant="ghost"
              />
            }
          >
            <X className="size-5" aria-hidden="true" />
          </SheetClose>
        </div>
        <nav
          aria-label={navigation.menu}
          className="mx-auto w-full max-w-lg px-6 py-4"
        >
          {links.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="flex min-h-12 items-center rounded-sm text-2xl font-medium tracking-tight focus-visible:outline-2 focus-visible:outline-white"
            >
              {label}
            </a>
          ))}
          <div className="mt-3 flex flex-wrap gap-x-6 border-t border-white/15 pt-3">
            {resourceLinks.map(({ href, label }) => (
              <a
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className="inline-flex min-h-11 items-center rounded-sm text-sm text-white/85 focus-visible:outline-2 focus-visible:outline-white"
              >
                {label}
              </a>
            ))}
          </div>
          <a
            href={cloudSignIn}
            className="my-3 inline-flex min-h-11 items-center rounded-full bg-white px-5 font-semibold text-brand-navy focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
          >
            {homepage.signIn}
          </a>
        </nav>
      </SheetPopup>
    </Sheet>
  );
}
