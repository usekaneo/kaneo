export function LinkTags({
  links,
}: {
  links: { href: string; label: string }[];
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {links.map(({ href, label }) => (
        <li key={href}>
          <a
            className="inline-flex min-h-11 items-center rounded-xl bg-(--tile,var(--fog)) px-4 py-2 font-medium text-[0.9375rem] transition-colors hover:bg-brand hover:text-ink focus-visible:outline-2 focus-visible:outline-ring"
            href={href}
          >
            {label}
          </a>
        </li>
      ))}
    </ul>
  );
}
