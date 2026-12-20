import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vite-plus/test";
import { PropertyRow } from "./property-row";

afterEach(cleanup);

it.each(["start", "center"] as const)(
  "gives long translated property labels a second line when aligned to %s",
  (align) => {
    const label = "Fälligkeitsdatum";
    render(
      <PropertyRow align={align} label={label}>
        23. Dezember
      </PropertyRow>,
    );
    const name = screen.getByText(label);
    expect(name).toHaveClass("line-clamp-2", "break-words");
    expect(name).not.toHaveClass("truncate");
    expect(screen.getByText("23. Dezember")).toBeVisible();
  },
);
