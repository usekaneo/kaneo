import Image from "next/image";
import Link from "next/link";
import { landing } from "@/lib/landing";
import { cloudSignIn, cloudSignUp, docsHref } from "@/lib/site-links";
import { cn } from "@/lib/utils";
import { MobileNavigation } from "./mobile-navigation";

const { homepage, navigation } = landing;
const navigationLinks = [
  { href: "/#features", label: navigation.product },
  { href: "/pricing", label: navigation.pricing },
  { href: docsHref("/core"), label: homepage.docs },
  { href: "/blog", label: navigation.blog },
  { href: "/community", label: navigation.community },
];

export function Navbar({ overSky = false }: { overSky?: boolean }) {
  const links = overSky
    ? [
        { ...navigationLinks[0], href: "#features" },
        ...navigationLinks.slice(1),
      ]
    : navigationLinks;

  const linkStyle = overSky
    ? "text-white/90 hover:text-white focus-visible:outline-white"
    : "text-muted-foreground hover:text-foreground focus-visible:outline-ring";

  return (
    <nav
      aria-label={homepage.primaryNavigation}
      className={cn(
        "relative z-10",
        overSky ? "text-white" : "border-b border-border bg-background",
      )}
    >
      <div
        className={cn(
          "mx-auto flex items-center justify-between gap-3 px-4 sm:px-6",
          overSky
            ? "max-w-[1600px] py-5 lg:px-10 lg:py-6 xl:px-14"
            : "max-w-[1248px] py-3",
        )}
      >
        <Link
          href="/"
          aria-label={navigation.home}
          className={cn(
            "shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4",
            linkStyle,
          )}
        >
          <Image
            src="/logo-light.svg"
            alt=""
            width={450}
            height={104}
            className={cn("h-auto w-[108px]", !overSky && "hidden dark:block")}
            loading="eager"
          />
          {!overSky && (
            <Image
              src="/logo-dark.svg"
              alt=""
              width={450}
              height={104}
              className="h-auto w-[108px] dark:hidden"
              loading="eager"
            />
          )}
        </Link>

        <div className="hidden items-center gap-6 lg:flex xl:gap-9">
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "rounded-sm text-[15px] font-medium focus-visible:outline-2 focus-visible:outline-offset-4",
                linkStyle,
              )}
            >
              {label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          <a
            href={cloudSignIn}
            className={cn(
              "hidden whitespace-nowrap rounded-full px-3 py-2 text-[15px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 sm:inline-block",
              linkStyle,
            )}
          >
            {homepage.signIn}
          </a>
          <a
            href={cloudSignUp}
            className={cn(
              "whitespace-nowrap rounded-full px-4 py-2.5 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2",
              overSky
                ? "bg-white text-brand-navy focus-visible:outline-white"
                : "bg-primary text-primary-foreground focus-visible:outline-ring",
            )}
          >
            {homepage.getStarted}
          </a>
          <MobileNavigation links={links} overSky={overSky} />
        </div>
      </div>
    </nav>
  );
}
