import { cn } from "@/lib/utils";
import type { Interval } from "@/lib/pricing";

export function PricingInterval({
  value,
  onChange,
}: {
  value: Interval;
  onChange: (value: Interval) => void;
}) {
  return (
    <fieldset
      aria-label="Billing interval"
      className="inline-flex rounded-xl bg-ink/10 p-1 text-ink"
    >
      {(["monthly", "annual"] as const).map((interval) => (
        <button
          aria-pressed={value === interval}
          className={cn(
            "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-4 font-semibold text-[0.9375rem] transition-colors focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
            value === interval ? "bg-ink text-white" : "hover:bg-ink/10",
          )}
          key={interval}
          onClick={() => onChange(interval)}
          type="button"
        >
          {interval === "monthly" ? "Monthly" : "Yearly"}
          {interval === "annual" ? (
            <span
              className={cn(
                "whitespace-nowrap font-medium",
                value === interval ? "text-brand" : "opacity-70",
              )}
            >
              2 months free
            </span>
          ) : null}
        </button>
      ))}
    </fieldset>
  );
}
