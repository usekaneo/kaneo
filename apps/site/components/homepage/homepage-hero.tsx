import { Action } from "@/components/brand/action";
import { Navbar } from "@/components/landing/navbar";
import { landing } from "@/lib/landing";
import { cloudSignUp, installationGuide } from "@/lib/site-links";
import { HeroBoard } from "./hero-board";

const { hero } = landing;

export function HomepageHero() {
  return (
    <div className="overflow-hidden bg-brand text-ink">
      <Navbar onBrand />
      <div className="wrap grid h-[56rem] grid-cols-3 grid-rows-[auto_1fr] gap-x-2 sm:gap-x-4 max-lg:h-[62rem] max-sm:h-[54rem]">
        <div className="col-span-3 pt-8 pb-10 md:pt-12 lg:col-span-2 lg:pt-16 lg:pb-10">
          <h1 className="display text-[clamp(2.5rem,5.35vw,4.9rem)] text-wrap">
            {hero.title} {hero.titleAccent.replace("'", "’")}
          </h1>
          <p className="mt-6 max-w-[34rem] text-pretty text-lg leading-relaxed md:text-xl">
            Kaneo is an open-source kanban tool with a backlog, calendar, Gantt
            chart and GitHub sync. Use our cloud or run it on your own server.
            New in version 3: plugins.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Action href={cloudSignUp} tone="ink">
              {hero.cloudCta}
            </Action>
            <Action href={installationGuide} tone="outline">
              Self-host for free
            </Action>
          </div>
          <p className="mt-4 text-ink/75 text-sm">{hero.trialNote}</p>
        </div>
        <HeroBoard />
      </div>
    </div>
  );
}
