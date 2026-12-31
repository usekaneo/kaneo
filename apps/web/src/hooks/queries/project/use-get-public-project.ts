import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import getPublicProject from "@/fetchers/project/get-public-project";

function useGetPublicProject(id: string) {
  const queryClient = useQueryClient();
  const [progress, setProgress] =
    useState<Awaited<ReturnType<typeof getPublicProject>>>();
  const query = useQuery({
    queryKey: ["public-project", id],
    queryFn: async ({ signal }) => {
      setProgress(undefined);
      const hasCachedBoard = !!queryClient.getQueryData(["public-project", id]);
      try {
        return await getPublicProject(
          { id },
          signal,
          hasCachedBoard
            ? undefined
            : (board) => {
                if (!signal.aborted) setProgress(board);
              },
        );
      } finally {
        if (!signal.aborted) setProgress(undefined);
      }
    },
    refetchOnMount: true,
  });
  return {
    ...query,
    data:
      query.data ??
      (query.isFetching && progress?.id === id ? progress : undefined),
  };
}

export default useGetPublicProject;
