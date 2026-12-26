import { Effect } from "effect";
import { InvalidArgument } from "../errors/errors.js";

export function checkLimit(limit: number) {
  return limit < 1
    ? Effect.fail(
        new InvalidArgument({ message: "--limit must be at least 1." }),
      )
    : Effect.void;
}
