import NumberFlow from "@number-flow/react";
import { Check } from "lucide-react";
import { Action } from "@/components/brand/action";
import { type Interval, type Plan, planHref } from "@/lib/pricing";
import { cn } from "@/lib/utils";

const timing = (duration: number) => ({
  duration,
  easing: "cubic-bezier(0.23, 1, 0.32, 1)",
});

export function PricingCard({
  plan,
  interval,
}: {
  plan: Plan;
  interval: Interval;
}) {
  const price = plan[interval];

  return (
    <article
      className={cn(
        "flex min-w-0 scroll-mt-8 flex-col rounded-3xl p-7 sm:p-9",
        plan.highlighted
          ? "bg-ink-panel text-white"
          : "border bg-background text-foreground",
      )}
      id={plan.id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="display display-sm text-2xl">{plan.name}</h2>
        {plan.highlighted ? (
          <span className="rounded-lg bg-brand px-2.5 py-1 font-semibold text-ink text-sm">
            Most popular
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 opacity-70">{plan.tagline}</p>

      <div className="mt-8 flex flex-wrap items-baseline gap-x-2">
        <NumberFlow
          className="display text-[4rem] tabular-nums"
          format={{
            style: "currency",
            currency: "USD",
            maximumFractionDigits: 0,
          }}
          locales="en-US"
          opacityTiming={timing(150)}
          respectMotionPreference
          transformTiming={timing(250)}
          value={price.price}
        />
        <span className="font-medium opacity-70">{price.suffix}</span>
      </div>
      <p className="mt-1 text-[0.9375rem] opacity-70">{price.note}</p>

      <Action
        className={cn(
          "mt-7 w-full",
          plan.cta.event && `plausible-event-name=${plan.cta.event}`,
        )}
        href={planHref(plan, interval)}
        tone={plan.highlighted ? "brand" : "outline"}
      >
        {plan.cta.label}
      </Action>

      <ul className="mt-8 space-y-3.5 border-current/15 border-t pt-8">
        {plan.features.map((feature) => (
          <li className="flex gap-3 leading-snug" key={feature}>
            <Check
              aria-hidden="true"
              className={cn(
                "size-5 shrink-0",
                plan.highlighted && "text-brand",
              )}
              strokeWidth={2.5}
            />
            {feature}
          </li>
        ))}
      </ul>
    </article>
  );
}
