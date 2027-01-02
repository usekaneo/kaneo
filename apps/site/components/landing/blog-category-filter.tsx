import type { BlogCategory } from "@/lib/blog/types";
import { blogCategoryPath } from "@/lib/blog/types";
import { cn } from "@/lib/utils";

export function BlogCategoryFilter({
  categories,
  activeSlug,
}: {
  categories: BlogCategory[];
  activeSlug?: string;
}) {
  const links = [
    { href: "/blog", label: "All posts", active: !activeSlug },
    ...categories.map((category) => ({
      href: blogCategoryPath(category.slug),
      label: category.name,
      active: category.slug === activeSlug,
    })),
  ];

  return (
    <nav aria-label="Blog categories" className="flex flex-wrap gap-2">
      {links.map(({ href, label, active }) => (
        <a
          aria-current={active ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 items-center rounded-xl px-4 font-medium text-[0.9375rem] transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-3",
            active
              ? "bg-primary text-primary-foreground"
              : "bg-fog hover:bg-brand hover:text-ink",
          )}
          href={href}
          key={href}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
