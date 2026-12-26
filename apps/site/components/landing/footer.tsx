import { KaneoMark } from "@/components/brand/kaneo-mark";
import { landing } from "@/lib/landing";
import { footerGroups } from "@/lib/navigation";

export function Footer() {
  return (
    <footer className="bg-ink text-white">
      <div className="wrap grid gap-14 pt-16 pb-10 md:pt-24 lg:grid-cols-[1fr_2.2fr]">
        <div>
          <a
            aria-label={landing.navigation.home}
            className="inline-block rounded-sm focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-6"
            href="/"
          >
            <KaneoMark className="size-16 text-brand" />
          </a>
          <p className="display display-sm mt-6 max-w-60 text-white">
            Open-source project management
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4">
          {footerGroups.map(({ title, links }) => (
            <div key={title}>
              <p className="font-semibold text-sm">{title}</p>
              <ul className="mt-3">
                {links.map(({ label, href }) => (
                  <li key={label}>
                    <a
                      className="inline-flex min-h-9 items-center rounded-sm text-[0.9375rem] text-white/65 transition-colors hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                      href={href}
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="border-white/15 border-t pt-6 text-sm text-white/55 lg:col-span-2">
          © {new Date().getUTCFullYear()} Kaneo
        </p>
      </div>
    </footer>
  );
}
