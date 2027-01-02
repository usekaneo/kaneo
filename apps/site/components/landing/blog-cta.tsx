import { Action } from "@/components/brand/action";
import { cloudSignUp } from "@/lib/site-links";
import { cn } from "@/lib/utils";

export function BlogCta({ compact = false }: { compact?: boolean }) {
  return (
    <aside
      className={cn(
        "rounded-2xl bg-brand text-ink",
        compact ? "p-6" : "p-7 md:p-10",
      )}
    >
      <p className={cn("display", compact ? "display-sm" : "display-md")}>
        Try Kaneo Cloud
      </p>
      <p
        className={cn(
          "mt-3 leading-relaxed",
          compact ? "text-[0.9375rem]" : "max-w-xl text-lg",
        )}
      >
        EU-hosted project management from $4 a month. Backups, updates, single
        sign-on and email support are included.
      </p>
      <div className={cn("flex flex-wrap gap-2.5", compact ? "mt-5" : "mt-7")}>
        <Action
          className={cn(compact && "w-full")}
          href={cloudSignUp}
          size={compact ? "md" : "lg"}
          tone="ink"
        >
          Start 14-day free trial
        </Action>
        <Action
          className={cn(compact && "w-full")}
          href="/pricing"
          size={compact ? "md" : "lg"}
          tone="outline"
        >
          See pricing
        </Action>
      </div>
      <p className="mt-3 text-sm opacity-75">No credit card required.</p>
    </aside>
  );
}
