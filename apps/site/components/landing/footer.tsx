import Image from "next/image";
import Link from "next/link";
import { landing } from "@/lib/landing";
import { discord, docsHref, repository, roadmap } from "@/lib/site-links";
import { appStoreUrl } from "@/lib/product";

const { footer } = landing.homepage;
const { navigation } = landing;
const groups = [
  {
    title: navigation.product,
    links: [
      { label: footer.cloud, href: "https://cloud.kaneo.app" },
      { label: footer.features, href: "/#features" },
      { label: navigation.pricing, href: "/pricing" },
      { label: navigation.comparisons, href: "/alternatives" },
      { label: navigation.guides, href: "/guides" },
      { label: navigation.blog, href: "/blog" },
      { label: "Plugins", href: "/plugins" },
      { label: landing.hero.appStore, href: appStoreUrl },
    ],
  },
  {
    title: navigation.resources,
    links: [
      { label: navigation.docs, href: docsHref("/core") },
      { label: footer.press, href: "/press" },
      { label: "GitHub", href: repository },
      { label: footer.license, href: repository + "/blob/main/LICENSE" },
      {
        label: footer.contributing,
        href: repository + "/blob/main/CONTRIBUTING.md",
      },
    ],
  },
  {
    title: navigation.community,
    links: [
      { label: navigation.community, href: "/community" },
      { label: "Discord", href: discord },
      {
        label: footer.sponsor,
        href: "https://github.com/sponsors/andrejsshell",
      },
      { label: navigation.roadmap, href: roadmap },
    ],
  },
  {
    title: footer.legal,
    links: [
      { label: footer.privacy, href: "/privacy" },
      { label: footer.terms, href: "/terms" },
      { label: footer.support, href: "mailto:support@kaneo.app" },
    ],
  },
];
const socials = [
  { id: "github", name: "GitHub", href: repository },
  { id: "discord", name: "Discord", href: discord },
];

export function Footer({ onHomepage = false }: { onHomepage?: boolean }) {
  return (
    <footer className="border-t border-brand-line bg-brand-tint px-4 py-12 text-brand-navy sm:px-6">
      <div className="mx-auto flex max-w-[1200px] flex-col justify-between gap-10 lg:flex-row">
        <div className="flex max-w-64 flex-col items-start gap-4 text-[15px] leading-6 text-brand-body">
          <Link href="/" aria-label={navigation.home}>
            <Image
              src="/logo-dark.svg"
              alt=""
              width={450}
              height={104}
              className="h-auto w-[108px]"
            />
          </Link>
          <p>{footer.tagline}</p>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-8 text-sm text-brand-body sm:grid-cols-4 lg:max-w-[780px] xl:gap-12">
          {groups.map(({ title, links }) => (
            <div
              className="flex min-w-0 flex-col items-start gap-3.5"
              key={title}
            >
              <strong className="font-semibold text-brand-navy">{title}</strong>
              {links.map(({ label, href }) =>
                href.startsWith("/") ? (
                  <Link
                    className="rounded-sm hover:text-brand-navy hover:underline focus-visible:outline-2 focus-visible:outline-brand-navy focus-visible:outline-offset-4"
                    href={
                      onHomepage && href === "/#features" ? "#features" : href
                    }
                    key={href}
                  >
                    {label}
                  </Link>
                ) : (
                  <a
                    className="rounded-sm hover:text-brand-navy hover:underline focus-visible:outline-2 focus-visible:outline-brand-navy focus-visible:outline-offset-4"
                    href={href}
                    key={href}
                  >
                    {label}
                  </a>
                ),
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mx-auto mt-12 flex max-w-[1200px] items-center justify-between border-t border-brand-line pt-6 text-sm text-brand-body">
        <span>© {new Date().getUTCFullYear()} Kaneo</span>
        <div className="flex gap-4 grayscale">
          {socials.map(({ id, name, href }) => (
            <a href={href} key={id} aria-label={name}>
              <Image
                src={`/images/homepage/${id}.svg`}
                alt=""
                width={18}
                height={18}
              />
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
