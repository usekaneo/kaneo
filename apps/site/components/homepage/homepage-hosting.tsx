import { Check } from "lucide-react";
import { Action } from "@/components/brand/action";
import { cloudSignUp, installationGuide } from "@/lib/site-links";
import { SectionIntro } from "./section-intro";

const cloud = [
  "Hosted in the EU",
  "Backups and updates handled",
  "14 days free, no credit card",
];
const own = [
  "Docker Compose or Helm",
  "Single sign-on included",
  "Community plugins",
];

function Points({ items }: { items: string[] }) {
  return (
    <ul className="mt-6 space-y-2.5">
      {items.map((item) => (
        <li className="flex items-center gap-2.5 font-medium" key={item}>
          <Check aria-hidden="true" className="size-5" strokeWidth={2.5} />
          {item}
        </li>
      ))}
    </ul>
  );
}

export function HomepageHosting() {
  return (
    <section
      aria-labelledby="hosting-heading"
      className="wrap pb-20 md:pb-32"
      id="hosting"
    >
      <SectionIntro
        id="hosting-heading"
        title="Use our cloud or your own server"
      >
        Kaneo is MIT licensed and has no enterprise edition. Community plugins
        only run on your own server.
      </SectionIntro>
      <div className="mt-10 grid gap-4 md:mt-14 lg:grid-cols-2">
        <article className="flex flex-col rounded-3xl bg-brand p-7 text-ink sm:p-12">
          <h3 className="font-semibold text-lg">Kaneo Cloud</h3>
          <p className="mt-6 flex flex-wrap items-end gap-x-3 gap-y-2">
            <span className="display text-[clamp(4rem,9vw,7rem)] leading-[0.8]">
              $5
            </span>
            <span className="font-medium text-ink/80 leading-snug">
              per person a month,
              <br />
              or $4 if it’s just you
            </span>
          </p>
          <Points items={cloud} />
          <div className="mt-auto flex flex-wrap gap-3 pt-10">
            <Action href={cloudSignUp} tone="ink">
              Start free trial
            </Action>
            <Action href="/pricing" tone="outline">
              See pricing
            </Action>
          </div>
        </article>
        <article className="flex flex-col rounded-3xl bg-fog p-7 sm:p-12">
          <h3 className="font-semibold text-lg">Your own server</h3>
          <p className="mt-6 flex flex-wrap items-end gap-x-3 gap-y-2">
            <span className="display text-[clamp(4rem,9vw,7rem)] leading-[0.8]">
              $0
            </span>
            <span className="font-medium text-foreground/75 leading-snug">
              for any number of people,
              <br />
              on hardware you control
            </span>
          </p>
          <Points items={own} />
          <code className="mt-8 block overflow-x-auto rounded-xl bg-ink px-5 py-4 font-mono text-sm text-white">
            <span className="select-none text-white/45">$ </span>
            docker compose up -d
          </code>
          <div className="mt-auto pt-6">
            <Action href={installationGuide}>Read the install guide</Action>
          </div>
        </article>
      </div>
    </section>
  );
}
