"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { type ExtensionPointId, extensionPoints } from "./extension-points";
import { PluginScene } from "./plugin-scene";

export function PluginExplorer() {
  const [active, setActive] = useState<ExtensionPointId>("view");

  return (
    <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.6fr] lg:gap-14">
      <div className="lg:order-2">
        <PluginScene point={active} />
      </div>
      <fieldset aria-label="Places a plugin can extend Kaneo">
        {extensionPoints.map(({ id, title, description, Icon }) => {
          const selected = id === active;
          return (
            <button
              aria-pressed={selected}
              className={cn(
                "flex w-full cursor-pointer gap-4 rounded-2xl p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-brand",
                selected ? "bg-white/10" : "hover:bg-white/5",
              )}
              key={id}
              onClick={() => setActive(id)}
              type="button"
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  "mt-0.5 size-5 shrink-0 transition-colors",
                  selected ? "text-brand" : "text-white/50",
                )}
              />
              <span>
                <span className="block font-semibold text-lg leading-snug">
                  {title}
                </span>
                <span
                  className={cn(
                    "mt-1 block text-[0.9375rem] leading-relaxed",
                    selected ? "text-white/80" : "text-white/60",
                  )}
                >
                  {description}
                </span>
              </span>
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}
