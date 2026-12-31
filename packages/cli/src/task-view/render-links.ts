import { linkColumns } from "../external-links/link-columns.js";
import type { LinkJson } from "../external-links/link-json.js";
import { type Cell, text } from "../render/cell.js";
import { renderTable } from "../render/table.js";
import type { Ui } from "../render/ui.js";
import { sectionTitle } from "./section-title.js";

export function renderLinks(ui: Ui, links: ReadonlyArray<LinkJson>): string[] {
  if (links.length === 0) return [];
  const { theme } = ui;
  return [
    sectionTitle(ui, "Links"),
    ...renderTable(
      ui,
      links,
      [
        ...linkColumns(ui),
        {
          header: "Source",
          optional: true,
          cell: (link): Cell =>
            link.source === "manual" ? [] : [text(link.source, theme.muted)],
        },
      ],
      { width: ui.caps.columns, indent: 4, gap: 2 },
    ),
    "",
  ];
}
