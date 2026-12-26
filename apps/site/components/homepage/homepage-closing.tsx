import { Action } from "@/components/brand/action";
import { KaneoMark } from "@/components/brand/kaneo-mark";
import { landing } from "@/lib/landing";
import { cloudSignUp, installationGuide } from "@/lib/site-links";

export function HomepageClosing() {
  return (
    <section
      aria-labelledby="closing-heading"
      className="relative overflow-hidden bg-brand text-ink"
    >
      <KaneoMark className="-bottom-48 pointer-events-none absolute right-[max(-4rem,calc(50%-48rem))] size-[42rem] max-lg:hidden" />
      <div className="wrap relative py-24 md:py-40">
        <h2 className="display display-xl max-w-3xl" id="closing-heading">
          Try it with your team
        </h2>
        <div className="mt-10 flex flex-wrap gap-3">
          <Action href={cloudSignUp} tone="ink">
            {landing.hero.cloudCta}
          </Action>
          <Action href={installationGuide} tone="outline">
            Self-host for free
          </Action>
        </div>
        <p className="mt-4 text-ink/75 text-sm">{landing.hero.trialNote}</p>
      </div>
    </section>
  );
}
