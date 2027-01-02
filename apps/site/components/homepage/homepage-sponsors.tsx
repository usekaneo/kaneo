import Image from "next/image";
import { sponsorPage } from "@/lib/site-links";
import { cn } from "@/lib/utils";
import {
  avatarSize,
  currentSponsors,
  neonSponsors,
  pastSponsors,
} from "./sponsors";

const focus =
  "focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4";

export function HomepageSponsors() {
  return (
    <div className="mt-20 border-t pt-14 md:mt-28" id="sponsors">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.9fr] lg:gap-20">
        <div>
          <h2 className="display display-md">Who pays for Kaneo</h2>
          <p className="mt-4 max-w-sm text-muted-foreground leading-relaxed">
            Cloud subscriptions and sponsors pay for the work on Kaneo.{" "}
            <a
              className={cn(
                "rounded-sm font-medium text-foreground underline decoration-2 decoration-brand underline-offset-4 hover:decoration-current",
                focus,
              )}
              href={sponsorPage}
            >
              Sponsor Kaneo
            </a>
          </p>
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-x-12 gap-y-8">
            {neonSponsors ? (
              <a
                className={cn("rounded-md", focus)}
                href="https://neon.com"
                rel="noreferrer"
                target="_blank"
              >
                <Image
                  alt="Neon"
                  className="h-auto w-44 dark:hidden"
                  height={68}
                  src="/images/neon-logo-light.svg"
                  width={246}
                />
                <Image
                  alt="Neon"
                  className="hidden h-auto w-44 dark:block"
                  height={68}
                  src="/images/neon-logo-dark.svg"
                  width={246}
                />
              </a>
            ) : null}
            <a
              className={cn("rounded-lg", focus)}
              href="https://www.blacksmith.sh/"
              rel="noreferrer"
              target="_blank"
            >
              <Image
                alt="CI powered by Blacksmith"
                className="h-auto w-52 rounded-lg"
                height={252}
                src="/images/blacksmith-powered.png"
                width={736}
              />
            </a>
          </div>
          <ul className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-5">
            {currentSponsors.map((sponsor) => (
              <li key={sponsor.login}>
                <a
                  className={cn(
                    "group flex items-center gap-3 rounded-full pr-2",
                    focus,
                  )}
                  href={`https://github.com/${sponsor.login}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  <img
                    alt=""
                    className={cn("rounded-full", avatarSize(sponsor.tier))}
                    loading="lazy"
                    src={sponsor.avatarUrl}
                  />
                  <span>
                    <span className="block font-medium group-hover:underline">
                      {sponsor.name ?? sponsor.login}
                    </span>
                    {sponsor.founding ? (
                      <span className="block text-muted-foreground text-sm">
                        Founding sponsor
                      </span>
                    ) : null}
                  </span>
                </a>
              </li>
            ))}
          </ul>
          {pastSponsors.length > 0 ? (
            <div className="mt-10 flex flex-wrap items-center gap-2.5">
              <p className="mr-2 text-muted-foreground text-sm">
                Past sponsors
              </p>
              {pastSponsors.map((sponsor) => (
                <a
                  className={cn("rounded-full", focus)}
                  href={`https://github.com/${sponsor.login}`}
                  key={sponsor.login}
                  rel="noreferrer"
                  target="_blank"
                  title={`${sponsor.name ?? sponsor.login}${sponsor.founding ? ", founding sponsor" : ""}`}
                >
                  <img
                    alt={sponsor.name ?? sponsor.login}
                    className="size-9 rounded-full"
                    loading="lazy"
                    src={sponsor.avatarUrl}
                  />
                </a>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
