export function isComposing(event: KeyboardEvent) {
  // Safari clears isComposing before the keydown that confirms an IME candidate.
  return event.isComposing || event.keyCode === 229;
}
