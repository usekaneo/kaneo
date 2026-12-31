const protectedBranches = new Set([
  "main",
  "master",
  "develop",
  "staging",
  "production",
]);

export function pushedBranch({ ref, after }: { ref: string; after?: string }) {
  if (!ref.startsWith("refs/heads/") || /^0+$/.test(after ?? "")) return null;
  const name = ref.slice("refs/heads/".length);
  if (!name || protectedBranches.has(name)) return null;
  return { name, path: name.split("/").map(encodeURIComponent).join("/") };
}
