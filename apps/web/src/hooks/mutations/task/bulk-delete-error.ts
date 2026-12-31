export type DeletedTask = { id: string; projectId: string };

export class BulkDeleteError extends Error {
  constructor(
    readonly deleted: DeletedTask[],
    cause: unknown,
  ) {
    super("Some tasks could not be deleted", { cause });
  }
}
