/** Cuts the notch that turns the third bar into the arm of the K. */
export function MarkNotch() {
  return (
    <svg
      aria-hidden="true"
      className="absolute top-[47%] right-[-1px] h-[24%] w-[62%] text-brand max-lg:hidden"
      fill="currentColor"
      preserveAspectRatio="none"
      viewBox="0 0 100 100"
    >
      <path d="M100 0 3 48q-4 2 0 5l97 47Z" />
    </svg>
  );
}
