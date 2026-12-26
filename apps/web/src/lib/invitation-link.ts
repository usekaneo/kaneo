// Self-hosted instances can have a stale configured URL. The current origin works for the sender.
export function buildInvitationLink(invitationId: string): string {
  return `${window.location.origin}/invitation/accept/${invitationId}`;
}
