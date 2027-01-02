import Image from "next/image";
import { docsHref } from "@/lib/site-links";
import { cn } from "@/lib/utils";

export function IntegrationLink({
  name,
  path,
  icon,
  after,
}: {
  name: string;
  path: string;
  icon?: string;
  /** Punctuation that must stay on the same line as the name. */
  after?: string;
}) {
  return (
    <span className="whitespace-nowrap">
      <a
        className="group inline-flex items-baseline gap-[0.22em] whitespace-nowrap rounded-md text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4"
        href={docsHref(`/core/integrations/${path}`)}
      >
        {icon ? (
          <Image
            alt=""
            className={cn(
              "inline size-[0.78em] translate-y-[0.06em]",
              icon === "github" && "dark:invert",
            )}
            height={40}
            src={`/images/integrations/${icon}.svg`}
            width={40}
          />
        ) : null}
        <span className="underline decoration-[0.07em] decoration-foreground/15 underline-offset-[0.14em] transition-colors group-hover:decoration-brand">
          {name}
        </span>
      </a>
      {after}
    </span>
  );
}
