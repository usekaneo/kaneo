// Raised only by local validation, before any provider request is sent.
export class IssuePreparationError extends Error {
  constructor(error: unknown) {
    super(
      error instanceof Error ? error.message : "Provider destination rejected",
    );
  }
}
