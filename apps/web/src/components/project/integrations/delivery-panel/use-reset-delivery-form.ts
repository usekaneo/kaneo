import { useEffect, useRef } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";

// Keep unsaved edits on refresh, but never carry credentials to a different project or connection.
export function useResetDeliveryForm<T extends FieldValues>(
  { reset, formState: { isDirty } }: UseFormReturn<T>,
  projectId: string,
  integrationId: string | undefined,
  values: T,
) {
  const key = `${projectId}:${integrationId ?? "none"}`;
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (isDirty && previous.current === key) return;
    reset(values);
    previous.current = key;
  }, [isDirty, key, reset, values]);
}
