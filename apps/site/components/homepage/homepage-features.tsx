import type { ReactNode } from "react";
import { RelationsFeaturePreview } from "@/components/landing/relations-feature-preview";
import { TaskFeaturePreview } from "@/components/landing/task-feature-preview";
import { docsHref } from "@/lib/site-links";
import { cn } from "@/lib/utils";

function Copy({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="max-w-md">
      <h3 className="display display-md">{title}</h3>
      <div className="mt-4 text-pretty text-[1.0625rem] leading-relaxed [&_p]:opacity-75">
        {children}
      </div>
    </div>
  );
}

const panel = "rounded-3xl p-6 sm:p-10";

export function HomepageFeatures() {
  return (
    <section
      aria-labelledby="features-heading"
      className="wrap pt-20 md:pt-32"
      id="features"
    >
      <h2 className="display display-lg max-w-4xl" id="features-heading">
        What you can do with a task
      </h2>
      <div className="mt-10 grid gap-4 md:mt-14 lg:grid-cols-2">
        <article
          className={cn(
            panel,
            "grid items-center gap-10 bg-ink-panel text-white lg:col-span-2 lg:grid-cols-[1fr_1.25fr] lg:gap-16 lg:p-16",
          )}
        >
          <Copy title="Merge a pull request and its task moves to done">
            <p>
              Issues and labels sync in both directions. When someone opens a
              linked pull request, the task moves to review.
            </p>
            <a
              className="mt-5 inline-flex min-h-11 items-center rounded-sm font-semibold text-brand underline decoration-2 underline-offset-6 hover:no-underline focus-visible:outline-2 focus-visible:outline-brand"
              href={docsHref("/core/integrations/github/setup")}
            >
              Set up GitHub
            </a>
          </Copy>
          <div className="text-foreground">
            <TaskFeaturePreview github />
          </div>
        </article>
        <article className={cn(panel, "flex flex-col gap-10 bg-fog")}>
          <Copy title="Split it into subtasks">
            <p>
              Every subtask can have its own owner. The parent task keeps the
              description and shows how many are done.
            </p>
          </Copy>
          <div className="mt-auto">
            <TaskFeaturePreview />
          </div>
        </article>
        <article className={cn(panel, "flex flex-col gap-10 bg-fog")}>
          <Copy title="Mark what blocks it">
            <p>
              Link tasks that depend on each other. From a task that is waiting,
              you can open the one it is waiting for.
            </p>
          </Copy>
          <div className="mt-auto">
            <RelationsFeaturePreview />
          </div>
        </article>
      </div>
    </section>
  );
}
