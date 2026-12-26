import type { BlogAuthor } from "./types";

const all: BlogAuthor[] = [
  {
    id: "andrej",
    name: "Andrej Acevski",
    role: "Founder, Kaneo",
    url: "https://github.com/andrejsshell",
  },
  {
    id: "kaneo-team",
    name: "The Kaneo team",
    role: "Kaneo",
    url: "https://github.com/usekaneo/kaneo",
  },
];

export const authors = new Map(all.map((author) => [author.id, author]));
