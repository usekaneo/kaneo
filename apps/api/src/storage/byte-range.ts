/** Resolves a single `bytes=` range. Callers reject every other form. */
export function resolveByteRange(range: string, size: number) {
  const [first = "", last = ""] = range.replace("bytes=", "").split("-");
  const start = first ? Number(first) : Math.max(size - Number(last), 0);
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  if (start > end) {
    throw Object.assign(new Error("Range not satisfiable"), {
      name: "InvalidRange",
    });
  }
  return { start, end };
}
