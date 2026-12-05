import { ArrowUpRight } from "lucide-react";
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
        "group relative flex h-full min-w-0 flex-col focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring",
        featured
          ? "min-h-80 justify-center rounded-[24px] bg-brand-navy p-7 pr-12 text-white md:p-10 md:pr-14"
          : "border-t py-5 pr-8",
      )}
      href={href}
    >
      <ArrowUpRight
        aria-hidden="true"
        className={cn(
          "absolute size-4 transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5",
          featured
            ? "right-7 top-7 md:right-8 md:top-8"
            : "right-0 top-6 text-muted-foreground",
        )}
      />
      {meta?.length ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-2 text-xs",
            featured ? "text-[#c5d3ef]" : "text-muted-foreground",
          )}
        >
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
          "text-balance font-semibold group-hover:underline decoration-1 underline-offset-4",
          meta?.length && "mt-2",
          featured
            ? "text-[clamp(1.65rem,3vw,2.4rem)] leading-[1.12] tracking-[-0.035em]"
            : "text-lg leading-snug",
        )}
      >
        {title}
      </h3>
      <p
        className={cn(
          "mt-2 leading-relaxed",
          featured
            ? "mt-4 max-w-[46ch] text-base text-[#d4def4]"
            : "line-clamp-2 text-sm text-muted-foreground",
        )}
      >
        {body}
      </p>
      {footer ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-2 text-xs",
            featured ? "mt-6 text-[#c5d3ef]" : "mt-4 text-muted-foreground",
          )}
        >
          {footer}
        </div>
      ) : null}
    </a>
  );
}
