"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Action } from "@/components/brand/action";
import { Logo } from "@/components/landing/logo";
import {
  Sheet,
  SheetClose,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { landing } from "@/lib/landing";
import { primaryLinks, secondaryLinks } from "@/lib/navigation";
import { cloudSignIn, cloudSignUp } from "@/lib/site-links";

const { navigation } = landing;
const iconButton =
  "inline-flex size-11 cursor-pointer items-center justify-center rounded-xl hover:bg-current/8 focus-visible:outline-2 focus-visible:outline-current";

export function MobileNavigation() {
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
        className={`${iconButton} -mr-2 lg:hidden`}
      >
        <Menu aria-hidden="true" className="size-6" />
      </SheetTrigger>
      <SheetPopup
        className="max-h-dvh overflow-y-auto bg-brand text-ink motion-reduce:transition-none"
        showCloseButton={false}
        side="top"
      >
        <SheetTitle className="sr-only">{navigation.menu}</SheetTitle>
        <div className="wrap flex h-20 shrink-0 items-center justify-between">
          <a aria-label={navigation.home} href="/">
            <Logo onBrand />
          </a>
          <SheetClose
            aria-label={navigation.closeMenu}
            className={`${iconButton} -mr-2`}
          >
            <X aria-hidden="true" className="size-6" />
          </SheetClose>
        </div>
        <nav aria-label={navigation.menu} className="wrap pt-2 pb-8">
          {primaryLinks.map(({ href, label }) => (
            <a
              className="display flex min-h-13 items-center rounded-sm text-[2rem] focus-visible:outline-2 focus-visible:outline-ink"
              href={href}
              key={href}
              onClick={() => setOpen(false)}
            >
              {label}
            </a>
          ))}
          <div className="mt-5 grid grid-cols-2 border-ink/15 border-t-2 pt-3">
            {secondaryLinks.map(({ href, label }) => (
              <a
                className="flex min-h-11 items-center rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-ink"
                href={href}
                key={href}
                onClick={() => setOpen(false)}
              >
                {label}
              </a>
            ))}
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Action href={cloudSignUp} tone="ink">
              Get started
            </Action>
            <Action href={cloudSignIn} tone="outline">
              Sign in
            </Action>
          </div>
        </nav>
      </SheetPopup>
    </Sheet>
  );
}
