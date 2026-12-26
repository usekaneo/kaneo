import { cn } from "@/lib/utils";
import type { ExtensionPointId } from "./extension-points";

const ghost = "rounded-md bg-foreground/8";
const plugged =
  "bg-brand text-ink font-semibold shadow-[0_0_0_4px_rgb(140_196_255/0.25)]";
const fade =
  "transition-[opacity,translate] duration-300 ease-out motion-reduce:transition-none";

/** A sketch of the app that shows where a plugin's part appears. */
export function PluginScene({ point }: { point: ExtensionPointId }) {
  const layer = (id: ExtensionPointId, hidden: string) =>
    cn(
      fade,
      point === id ? "opacity-100" : `pointer-events-none opacity-0 ${hidden}`,
    );

  return (
    <div
      aria-hidden="true"
      className="relative aspect-[16/11] w-full select-none overflow-hidden rounded-2xl bg-background text-[0.6875rem] text-foreground dark:ring-1 dark:ring-white/15 sm:text-sm"
    >
      <div className="absolute inset-y-0 left-0 w-[24%] space-y-2.5 border-r bg-sidebar p-3 sm:space-y-3.5 sm:p-5">
        <div className={cn(ghost, "mb-5 h-4 w-4/5 bg-foreground/15")} />
        {["w-3/5", "w-2/3", "w-1/2"].map((width) => (
          <div className={cn(ghost, "h-3", width)} key={width} />
        ))}
        <div
          className={cn(
            "-mx-1 rounded-md px-2 py-1 sm:-mx-2",
            plugged,
            layer("page", "-translate-x-3"),
          )}
        >
          Reports
        </div>
      </div>

      <div className="absolute inset-y-0 right-0 left-[24%] flex flex-col">
        <div className="flex items-center gap-1 border-b p-2 sm:gap-1.5 sm:p-3.5">
          {["Board", "List", "Calendar"].map((name) => (
            <span
              className={cn(
                "rounded-md px-1.5 py-1 text-muted-foreground sm:px-2.5",
                name === "Board" &&
                  point !== "view" &&
                  "bg-foreground/8 text-foreground",
              )}
              key={name}
            >
              {name}
            </span>
          ))}
          <span
            className={cn(
              "rounded-md px-1.5 py-1 sm:px-2.5",
              plugged,
              layer("view", "-translate-y-2"),
            )}
          >
            Gantt
          </span>
        </div>

        <div className="relative flex-1">
          <div
            className={cn(
              "absolute inset-0 grid grid-cols-3 gap-2 p-3 sm:gap-3 sm:p-5",
              fade,
              point === "view" || point === "page"
                ? "opacity-0"
                : "opacity-100",
            )}
          >
            {[3, 2, 1].map((count) => (
              <div className="space-y-2 sm:space-y-3" key={count}>
                <div className={cn(ghost, "h-3 w-1/2 bg-foreground/15")} />
                {Array.from({ length: count }, (_, index) => (
                  <div
                    className="space-y-2 rounded-lg border p-2 sm:p-3"
                    // eslint-disable-next-line react/no-array-index-key -- Fixed decorative placeholders.
                    key={index}
                  >
                    <div className={cn(ghost, "h-2.5 w-full")} />
                    <div className={cn(ghost, "h-2.5 w-2/3")} />
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div
            className={cn(
              "absolute inset-0 space-y-3 p-4 sm:space-y-4 sm:p-6",
              layer("view", "translate-y-3"),
            )}
          >
            {[
              ["0%", "38%"],
              ["18%", "44%"],
              ["34%", "30%"],
              ["52%", "40%"],
              ["66%", "34%"],
            ].map(([left, width]) => (
              <div
                className="h-5 rounded-md bg-brand sm:h-8"
                key={left}
                style={{ marginLeft: left, width }}
              />
            ))}
          </div>

          <div
            className={cn(
              "absolute inset-3 flex items-end gap-2 rounded-xl bg-brand p-4 sm:inset-6 sm:gap-4 sm:p-8",
              layer("page", "translate-y-3"),
            )}
          >
            {["45%", "70%", "55%", "90%", "75%"].map((height) => (
              <div
                className="flex-1 rounded-md bg-ink"
                key={height}
                style={{ height }}
              />
            ))}
          </div>
        </div>
      </div>

      <div
        className={cn(
          "absolute inset-y-0 right-0 w-[46%] space-y-4 border-l bg-background p-4 shadow-2xl sm:p-6",
          layer("panel", "translate-x-6"),
        )}
      >
        <div className={cn(ghost, "h-4 w-3/4 bg-foreground/15")} />
        <div className={cn(ghost, "h-2.5 w-full")} />
        <div className={cn(ghost, "h-2.5 w-5/6")} />
        <div className={cn("rounded-xl p-3 sm:p-4", plugged)}>
          <div className="flex justify-between">
            <span>Progress</span>
            <span>75%</span>
          </div>
          <div className="mt-2.5 h-2 rounded-full bg-ink/15">
            <div className="h-full w-3/4 rounded-full bg-ink" />
          </div>
        </div>
        <div className={cn(ghost, "h-2.5 w-2/3")} />
      </div>

      <div
        className={cn(
          "absolute inset-x-[16%] top-[20%] rounded-xl border bg-popover p-2 shadow-2xl sm:p-3",
          layer("command", "-translate-y-3"),
        )}
      >
        <div className="border-b px-2 pb-2.5 text-muted-foreground">
          export
          <span className="ml-0.5 inline-block h-3.5 w-px translate-y-0.5 bg-foreground" />
        </div>
        <div className={cn("mt-2.5 rounded-lg px-2.5 py-2", plugged)}>
          Export this week to CSV
        </div>
        <div className="space-y-3 px-2.5 py-3.5">
          <div className={cn(ghost, "h-2.5 w-1/2")} />
          <div className={cn(ghost, "h-2.5 w-2/5")} />
        </div>
      </div>

      <div
        className={cn(
          "absolute inset-x-3 bottom-3 rounded-xl bg-ink p-4 font-mono text-[0.625rem] text-white leading-loose shadow-2xl sm:inset-x-6 sm:bottom-6 sm:p-6 sm:text-[0.8125rem]",
          layer("server", "translate-y-4"),
        )}
      >
        <p>
          <span className="text-white/50">kaneo.on(</span>
          <span className="text-brand">"task.status_changed"</span>
          <span className="text-white/50">, …)</span>
        </p>
        <p>
          <span className="text-white/50">kaneo.routes.get(</span>
          <span className="text-brand">"/projects/:projectId/progress"</span>
          <span className="text-white/50">, …)</span>
        </p>
      </div>
    </div>
  );
}
