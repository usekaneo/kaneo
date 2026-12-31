import { readProviderPage } from "./read-provider-page";
import { runProviderPages } from "./run-provider-pages";

type IssueOutcome = "imported" | "updated" | "skipped";

export type ProviderImportResult = Record<IssueOutcome, number> & {
  errors?: string[];
};

type ImportCollection<T> = {
  name: string;
  pageSize: number;
  maxPages?: number;
  load: (page: number) => Promise<T[]>;
  identify: (item: T) => string;
  apply: (item: T) => Promise<IssueOutcome | void>;
};

export async function importNumberedProviderCollections<Issue, Change>(
  issues: ImportCollection<Issue>,
  changes: ImportCollection<Change>,
): Promise<ProviderImportResult> {
  const counts = { imported: 0, updated: 0, skipped: 0 };
  const errors: string[] = [];

  async function processCollection<T>({
    name,
    pageSize,
    maxPages = Infinity,
    load,
    identify,
    apply,
  }: ImportCollection<T>) {
    const complete = await runProviderPages(maxPages, async (page) => {
      let items: T[];
      try {
        items = await readProviderPage(() => load(page));
      } catch (error) {
        errors.push(`${name} page ${page}: ${errorMessage(error)}`);
        return false;
      }

      for (const item of items) {
        try {
          const outcome = await apply(item);
          if (outcome) counts[outcome]++;
        } catch (error) {
          errors.push(`${identify(item)}: ${errorMessage(error)}`);
        }
      }

      return items.length >= pageSize;
    });
    if (!complete) {
      // A full last page doesn't prove there is another page.
      try {
        if ((await readProviderPage(() => load(maxPages + 1))).length)
          errors.push(
            `${name} import stopped after ${maxPages} pages. More records remain.`,
          );
      } catch (error) {
        errors.push(
          `Could not verify whether more ${name} remain: ${errorMessage(error)}`,
        );
      }
    }
  }

  await processCollection(issues);
  await processCollection(changes);
  return errors.length ? { ...counts, errors } : counts;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
