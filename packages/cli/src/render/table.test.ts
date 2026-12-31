import { describe, expect, it } from "vite-plus/test";
import { text } from "./cell.js";
import { renderTable } from "./table.js";
import { plainCapabilities } from "./capabilities.js";
import { makeUi } from "./ui.js";
import { stringWidth } from "./width.js";

const ui = (columns: number) => makeUi({ ...plainCapabilities, columns });

type Row = { id: string; title: string; owner: string };

const rows: Row[] = [
  {
    id: "KAN-1",
    title: "Fix login redirect after device approval",
    owner: "Ada Lovelace",
  },
  { id: "KAN-22", title: "Dark mode", owner: "Grace Hopper" },
];

const columns = [
  { header: "ID", cell: (row: Row) => [text(row.id)] },
  {
    header: "Title",
    flex: true,
    minWidth: 10,
    cell: (row: Row) => [text(row.title)],
  },
  { header: "Owner", optional: true, cell: (row: Row) => [text(row.owner)] },
];

describe("renderTable", () => {
  it("shrinks the title before dropping the optional owner", () => {
    const wide = renderTable(ui(50), rows, columns, { width: 50, indent: 2 });
    expect(wide[0]).toContain("…");
    expect(wide[0]).toContain("Ada Lovelace");
    for (const line of wide) expect(stringWidth(line)).toBeLessThanOrEqual(50);

    const narrow = renderTable(ui(30), rows, columns, { width: 30, indent: 2 });
    expect(narrow[0]).toContain("Fix login");
    expect(narrow[0]).not.toContain("Ada");
    for (const line of narrow)
      expect(stringWidth(line)).toBeLessThanOrEqual(30);
  });

  it("right aligns numeric columns", () => {
    const lines = renderTable(
      ui(80),
      [{ n: 3 }, { n: 120 }],
      [
        {
          header: "N",
          align: "right" as const,
          cell: (row: { n: number }) => [text(String(row.n))],
        },
      ],
      { width: 80 },
    );
    expect(lines).toEqual(["  3", "120"]);
  });
});
