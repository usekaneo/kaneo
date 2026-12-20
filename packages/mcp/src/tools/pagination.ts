import { z } from "zod";

const paginationSchema = z.object({
  page: z.int().positive(),
  totalPages: z.int().positive(),
});

export function withTaskPagination(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("pagination" in payload))
    return payload;
  const { pagination, ...rest } = payload;
  const parsed = paginationSchema.safeParse(pagination);
  if (!parsed.success) return payload;

  // Put the continuation before the task list so truncated tool output retains it.
  const { page, totalPages } = parsed.data;
  return {
    totalPages,
    hasMorePages: page < totalPages,
    nextPage: page < totalPages ? page + 1 : null,
    pagination,
    ...rest,
  };
}
