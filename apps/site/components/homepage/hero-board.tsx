"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { HeroCard } from "./hero-card";
import { MarkNotch } from "./mark-notch";
import {
  advanceTask,
  type HeroColumnId,
  heroColumns,
  heroTasks,
} from "./hero-tasks";

const placement: Record<HeroColumnId, string> = {
  todo: "lg:col-start-1 lg:row-start-2 lg:mt-24 max-lg:mt-[11vw]",
  doing: "lg:col-start-2 lg:row-start-2 lg:mt-4 max-lg:mt-[5.5vw]",
  done: "lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:mt-20",
};

/** The Kaneo mark as a working board: three bars, and cards that move along. */
export function HeroBoard() {
  const board = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const [tasks, setTasks] = useState(heroTasks);
  const [raised, setRaised] = useState<HeroColumnId | null>(null);
  const [announcement, setAnnouncement] = useState("");

  function advance(id: string, interactive = true) {
    const root = board.current;
    if (!root) return;
    const cards = () =>
      Array.from(root.querySelectorAll<HTMLElement>("[data-hero-task]"));
    const before = new Map(
      cards().map((card) => [
        card.dataset.heroTask,
        card.getBoundingClientRect(),
      ]),
    );
    const next = advanceTask(tasks, id);
    const column = next[0].column;

    flushSync(() => {
      setTasks(next);
      setRaised(column);
      if (interactive) {
        const name = heroColumns.find((entry) => entry.id === column)?.name;
        setAnnouncement(`${next[0].title} moved to ${name}`);
      }
    });

    // Changing columns remounts the card, so keep keyboard focus on it.
    if (interactive) {
      cards()
        .find((card) => card.dataset.heroTask === id)
        ?.focus();
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    for (const card of cards()) {
      const from = before.get(card.dataset.heroTask);
      if (!from) continue;
      const to = card.getBoundingClientRect();
      const x = from.left - to.left;
      const y = from.top - to.top;
      if (!x && !y) continue;
      const moved = card.dataset.heroTask === id;
      card.animate(
        [
          {
            transform: `translate(${x}px, ${y}px) rotate(${moved ? -5 : 0}deg)`,
          },
          { transform: "none" },
        ],
        {
          duration: moved ? 520 : 320,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
      );
    }
  }

  // Show once that the cards move, unless the visitor got there first.
  const demo = useRef(advance);
  demo.current = advance;
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => {
      if (!touched.current) demo.current("KAN-27", false);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div
      className="contents"
      onFocus={() => {
        touched.current = true;
      }}
      ref={board}
    >
      {heroColumns.map((column, index) => {
        const nextColumn = heroColumns[(index + 1) % heroColumns.length].name;
        return (
          <section
            aria-label={column.name}
            className={`mark-bar hero-bar min-h-[26rem] px-1.5 pb-4 text-white [--bar-radius:0.75rem] sm:px-4 sm:[--bar-radius:1.5rem] lg:min-h-[30rem] ${placement[column.id]}`}
            key={column.id}
            style={{
              zIndex: raised === column.id ? 2 : 1,
              animationDelay: `${index * 90}ms`,
            }}
          >
            <p className="display -skew-y-[11.4deg] origin-left px-1 pt-5 pb-3 text-[0.8125rem] sm:pt-12 sm:pb-4 sm:text-2xl lg:pt-16 lg:text-[1.75rem]">
              {column.name}
            </p>
            {column.id === "done" ? <MarkNotch /> : null}
            <div className="relative space-y-2 sm:space-y-3">
              {tasks
                .filter((task) => task.column === column.id)
                .map((task) => (
                  <HeroCard
                    key={task.id}
                    nextColumn={nextColumn}
                    onAdvance={(id) => {
                      touched.current = true;
                      advance(id);
                    }}
                    task={task}
                  />
                ))}
            </div>
          </section>
        );
      })}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
