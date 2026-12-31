import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { DeliveryId } from "@/fetchers/delete-delivery-integration";
import { useDisconnectIntegration } from "./use-disconnect-integration";

export function useDeliveryActions<Request, Integration>(
  id: DeliveryId,
  projectId: string,
  save: (projectId: string, request: Request) => Promise<Integration>,
) {
  const queryClient = useQueryClient();
  const queryKey = [
    `${id === "webhook" ? "generic-webhook" : id}-integration`,
    projectId,
  ];
  const disconnect = useDisconnectIntegration(id);
  const mutation = useMutation({
    mutationKey: queryKey,
    mutationFn: (request: Request) => save(projectId, request),
    onSuccess: async (integration) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, integration);
    },
  });
  return {
    saveIntegration: mutation.mutateAsync,
    deleteIntegration: disconnect.mutateAsync,
    isBusy: mutation.isPending || disconnect.isPending,
    isDeleting: disconnect.isPending,
  };
}
