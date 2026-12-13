"use client";

import { useEffect } from "react";

export function RevealOnScroll() {
  useEffect(() => {
    if (
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).dataset.revealState = "visible";
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );

    const elements = document.querySelectorAll<HTMLElement>(
      "[data-homepage-reveal]",
    );
    for (const element of elements) {
      if (element.getBoundingClientRect().top >= window.innerHeight) {
        element.dataset.revealState = "pending";
        observer.observe(element);
      }
    }

    return () => {
      observer.disconnect();
      for (const element of elements) {
        delete element.dataset.revealState;
      }
    };
  }, []);

  return null;
}
