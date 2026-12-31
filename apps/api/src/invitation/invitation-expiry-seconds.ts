const DEFAULT_EXPIRY_DAYS = 2;
const MAX_EXPIRY_DAYS = 365;

export function invitationExpirySeconds() {
  const days = Number(process.env.INVITATION_EXPIRY_DAYS);
  const isValid = Number.isInteger(days) && days > 0 && days <= MAX_EXPIRY_DAYS;
  return (isValid ? days : DEFAULT_EXPIRY_DAYS) * 24 * 60 * 60;
}
