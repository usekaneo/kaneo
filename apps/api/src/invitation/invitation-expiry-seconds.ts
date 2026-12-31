const DEFAULT_EXPIRY_DAYS = 2;

export function invitationExpirySeconds() {
  const days = Number(process.env.INVITATION_EXPIRY_DAYS);
  return (
    (Number.isInteger(days) && days > 0 ? days : DEFAULT_EXPIRY_DAYS) *
    24 *
    60 *
    60
  );
}
