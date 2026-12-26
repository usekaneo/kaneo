import { Action } from "@/components/brand/action";
import { Logo } from "@/components/landing/logo";
import { landing } from "@/lib/landing";
import { primaryLinks } from "@/lib/navigation";
import { cloudSignIn, cloudSignUp } from "@/lib/site-links";
import { cn } from "@/lib/utils";
import { MobileNavigation } from "./mobile-navigation";

const { navigation } = landing;

export function Navbar({ onBrand = false }: { onBrand?: boolean }) {
  return (
    <nav
      aria-label="Main navigation"
      className={cn("relative z-20", onBrand ? "text-ink" : "border-b")}
    >
      <div className="wrap flex h-20 items-center justify-between gap-4">
        <div className="flex items-center gap-9">
          <a
            aria-label={navigation.home}
            className="rounded-sm focus-visible:outline-2 focus-visible:outline-current focus-visible:outline-offset-6"
            href="/"
          >
            <Logo onBrand={onBrand} />
          </a>
          <div className="hidden items-center gap-1 lg:flex">
            {primaryLinks.map(({ href, label }) => (
              <a
                className="rounded-lg px-3 py-2 font-medium text-[0.9375rem] transition-colors hover:bg-current/8 focus-visible:outline-2 focus-visible:outline-current"
                href={href}
                key={href}
              >
                <span>{label}</span>
              </a>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <a
            className="hidden rounded-lg px-3 py-2 font-medium text-[0.9375rem] transition-colors hover:bg-current/8 focus-visible:outline-2 focus-visible:outline-current sm:block"
            href={cloudSignIn}
          >
            Sign in
          </a>
          <Action
            className="max-sm:hidden"
            href={cloudSignUp}
            size="md"
            tone={onBrand ? "ink" : "primary"}
          >
            Get started
          </Action>
          <MobileNavigation />
        </div>
      </div>
    </nav>
  );
}
