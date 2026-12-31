type ProjectRef = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
};

export function matchProject<P extends ProjectRef>(
  projects: ReadonlyArray<P>,
  reference: string,
): P | undefined {
  const trimmed = reference.trim();
  const byId = projects.find((project) => project.id === trimmed);
  if (byId) return byId;
  const normalized = trimmed.normalize("NFKC").toLowerCase();
  for (const field of ["slug", "name"] as const) {
    const matches = projects.filter(
      (project) =>
        project[field].normalize("NFKC").toLowerCase() === normalized,
    );
    if (matches.length) return matches.length === 1 ? matches[0] : undefined;
  }
  return undefined;
}
