import { useQuery } from "@tanstack/react-query";
import { getPendingInvitations } from "@/fetchers/invitation/get-pending-invitations";
import { authClient } from "@/lib/auth-client";
import { isUnauthorizedError } from "@/lib/http-error";

export function pendingInvitationsQueryKey(email?: string) {
  return ["invitations", "pending", email?.toLowerCase()] as const;
}

export function usePendingInvitations() {
  const { data: session } = authClient.useSession();

  return useQuery({
    queryKey: pendingInvitationsQueryKey(session?.user?.email),
    queryFn: getPendingInvitations,
    enabled: !!session?.user?.email,
    refetchInterval: (query) =>
      isUnauthorizedError(query.state.error) ? false : 60000,
  });
}
