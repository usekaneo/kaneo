import * as v from "valibot";

export function configValidator<T>(
  schema: v.GenericSchema<unknown, T>,
  verify?: (config: T) => Promise<void>,
) {
  return async (input: unknown) => {
    try {
      const result = v.safeParse(schema, input);
      if (!result.success) {
        return {
          valid: false,
          errors: result.issues.map((issue) => issue.message),
        };
      }
      if (verify) await verify(result.output);
      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        errors: [error instanceof Error ? error.message : "Invalid config"],
      };
    }
  };
}
