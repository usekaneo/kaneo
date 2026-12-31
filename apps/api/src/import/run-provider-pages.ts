export async function runProviderPages(
  maxPages: number,
  processPage: (page: number) => Promise<boolean>,
): Promise<boolean> {
  for (let page = 1; page <= maxPages; page++) {
    if (!(await processPage(page))) return true;
  }
  return false;
}
