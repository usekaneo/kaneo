import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ContentCard({
  href,
  meta,
  title,
  body,
  footer,
  featured = false,
}: {
  href: string;
  meta?: ReactNode[];
  title: ReactNode;
  body: ReactNode;
  footer?: ReactNode;
  featured?: boolean;
}) {
  return (
    <a
      className={cn(
        "flex h-full min-w-0 flex-col rounded-2xl transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-3",
        featured
          ? "bg-ink-panel p-7 text-white hover:bg-brand hover:text-ink md:p-12"
          : "bg-(--tile,var(--fog)) p-6 hover:bg-brand hover:text-ink",
      )}
      href={href}
    >
      {meta?.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm opacity-70">
          {meta.map((item, index) => (
            // eslint-disable-next-line react/no-array-index-key -- Meta entries are a fixed, ordered list.
            <Fragment key={index}>
              {index > 0 ? <span aria-hidden="true">·</span> : null}
              <span>{item}</span>
            </Fragment>
          ))}
        </div>
      ) : null}
      <h3
        className={cn(
          "display",
          featured
            ? "max-w-3xl text-[clamp(1.875rem,4vw,3.5rem)]"
            : "display-sm text-balance",
        )}
      >
        {title}
      </h3>
      <p
        className={cn(
          "opacity-75",
          featured
            ? "mt-5 max-w-2xl text-lg leading-relaxed"
            : "mt-2.5 line-clamp-3 text-[0.9375rem] leading-relaxed",
        )}
      >
        {body}
      </p>
      {footer ? (
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-6 text-sm">
          {footer}
        </div>
      ) : null}
    </a>
  );
}
