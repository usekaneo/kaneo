import { text } from "../render/cell.js";
import type { Column } from "../render/table.js";
import type { Ui } from "../render/ui.js";
import type { LinkJson } from "./link-json.js";

function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//u, "").replace(/\/$/u, "");
}

export function linkColumns(ui: Ui): Column<LinkJson>[] {
  return [
    {
      header: "Title",
      flex: true,
      minWidth: 12,
      cell: (link) => [
        text(link.title ?? displayUrl(link.url), undefined, link.url),
      ],
    },
    {
      header: "URL",
      flex: true,
      optional: true,
      minWidth: 16,
      cell: (link) =>
        link.title ? [text(displayUrl(link.url), ui.theme.info, link.url)] : [],
    },
  ];
}
