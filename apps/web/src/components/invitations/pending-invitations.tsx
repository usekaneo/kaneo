import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { CheckCircle, Mail, X, UserXIcon, UserCheckIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { acceptWorkspaceInvitation } from "@/hooks/mutations/workspace-user/accept-workspace-invitation";
import {
  pendingInvitationsQueryKey,
  usePendingInvitations,
} from "@/hooks/queries/invitation/use-pending-invitations";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { formatDateMedium } from "@/lib/format";
import { toast } from "@/lib/toast";

type InvitationResponse = { id: string; action: "accept" | "decline" };

type PendingInvitationsProps = {
  onContinue?: () => void;
  className?: string;
};

export function PendingInvitations({
  onContinue,
  className,
}: PendingInvitationsProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    data: invitations = [],
    isLoading,
    isError,
    refetch,
  } = usePendingInvitations();
  const [pending, setPending] = useState<InvitationResponse | null>(null);

  const respond = async (
    invitation: (typeof invitations)[number],
    action: InvitationResponse["action"],
  ) => {
    if (pending) return;
    setPending({ id: invitation.id, action });
    try {
      if (action === "accept") {
        const workspaceId = await acceptWorkspaceInvitation(
          queryClient,
          invitation,
        );
        toast.success(t("invitations:toast.acceptSuccess"), {
          icon: UserCheckIcon,
        });
        await navigate({
          to: "/dashboard/workspace/$workspaceId",
          params: { workspaceId },
        });
        return;
      }

      const { error } = await authClient.organization.rejectInvitation({
        invitationId: invitation.id,
      });
      if (error) throw new Error(error.message);
      toast.success(t("invitations:toast.rejectSuccess"), { icon: UserXIcon });
      await queryClient.invalidateQueries({
        queryKey: pendingInvitationsQueryKey(invitation.email),
      });
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : action === "accept"
            ? t("invitations:toast.acceptError")
            : t("invitations:toast.rejectError"),
      );
    } finally {
      setPending(null);
    }
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner className="size-5 text-muted-foreground" />
      </div>
    );

  if (isError && invitations.length === 0)
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-20">
        <p>{t("common:error.messages.unknown")}</p>
        <Button variant="outline" onClick={() => void refetch()}>
          {t("common:error.tryAgain")}
        </Button>
      </div>
    );

  if (invitations.length === 0)
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="flex size-16 items-center justify-center rounded-full bg-muted/50 mb-4">
          <Mail className="size-8 text-muted-foreground/60" />
        </div>
        <h3 className="text-base font-semibold mb-2">
          {t("invitations:noPendingTitle")}
        </h3>
        <p className="text-sm text-muted-foreground max-w-md">
          {t("invitations:noPendingDescription")}
        </p>
        {onContinue && (
          <Button className="mt-6" onClick={onContinue}>
            {t("invitations:continueToSetup")}
          </Button>
        )}
      </div>
    );

  const now = Date.now();
  return (
    <>
      <div className={cn("rounded-lg border", className)}>
        <Table>
          <TableHeader>
            <TableRow className="border-b">
              <TableHead className="font-semibold">
                {t("invitations:table.workspace")}
              </TableHead>
              <TableHead className="font-semibold">
                {t("invitations:table.invitedBy")}
              </TableHead>
              <TableHead className="font-semibold">
                {t("invitations:table.expires")}
              </TableHead>
              <TableHead className="w-[100px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {invitations.map((invitation) => {
              const daysLeft =
                (new Date(invitation.expiresAt).getTime() - now) / 86_400_000;
              const expires = formatDateMedium(invitation.expiresAt);
              const processing =
                pending?.id === invitation.id ? pending.action : null;
              return (
                <TableRow
                  key={invitation.id}
                  className={cn(daysLeft <= 1 && "bg-destructive/5")}
                >
                  <TableCell id={invitation.id} className="font-medium">
                    {invitation.workspaceName}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {invitation.inviterName}
                  </TableCell>
                  <TableCell>
                    {daysLeft <= 3 ? (
                      <Badge
                        variant={daysLeft <= 1 ? "destructive" : "secondary"}
                        className="text-xs font-normal"
                      >
                        {expires}
                      </Badge>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        {expires}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void respond(invitation, "accept")}
                        aria-label={t("invitations:accept")}
                        aria-describedby={invitation.id}
                        loading={processing === "accept"}
                        disabled={!!pending}
                        className="size-7 p-0"
                      >
                        <CheckCircle className="size-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void respond(invitation, "decline")}
                        aria-label={t("invitations:decline")}
                        aria-describedby={invitation.id}
                        loading={processing === "decline"}
                        disabled={!!pending}
                        className="size-7 p-0 text-muted-foreground hover:text-destructive"
                      >
                        <X className="size-3" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {onContinue && (
        <div className="flex justify-center pt-2">
          <Button
            variant="ghost"
            onClick={onContinue}
            disabled={!!pending}
            className="text-muted-foreground hover:text-foreground"
          >
            {t("invitations:skipForNow")}
          </Button>
        </div>
      )}
    </>
  );
}
