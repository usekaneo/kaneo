import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  deleteTangledConnection,
  saveTangledConnection,
  type TangledConnectionInput,
} from "@/fetchers/tangled-integration/connection";

/** Without an integrationId, saving connects another repository. */
export function useEditTangledConnection(
  projectId: string,
  integrationId?: string,
) {
  const queryClient = useQueryClient();
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["tangled-integration", projectId],
    });
    await queryClient.invalidateQueries({
      queryKey: ["tangled-outcome", projectId],
    });
  };
  const save = useMutation({
    mutationFn: (input: Partial<TangledConnectionInput>) =>
      saveTangledConnection(projectId, input, integrationId),
    onSuccess: refresh,
  });
  const disconnect = useMutation({
    mutationFn: async () => {
      if (integrationId)
        await deleteTangledConnection(projectId, integrationId);
    },
    onSuccess: async () => {
      await Promise.all([
        refresh(),
        queryClient.invalidateQueries({ queryKey: ["external-links"] }),
      ]);
    },
  });
  return {
    save: save.mutateAsync,
    disconnect: disconnect.mutateAsync,
    isPending: save.isPending || disconnect.isPending,
  };
}
