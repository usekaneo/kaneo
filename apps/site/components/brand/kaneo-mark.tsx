import { cn } from "@/lib/utils";

/**
 * The Kaneo mark as three bars. `slot` draws the wedge that fits the notch in
 * the third bar, which the site uses to stand for a plugin.
 */
export function KaneoMark({
  className,
  slot = false,
}: {
  className?: string;
  slot?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      className={cn("overflow-visible", className)}
      fill="currentColor"
      viewBox="8 8 88 88"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M14.69 95.72C10.57 96.6 8 95.26 8 93.66V29.94c.01-1.29.26-2.2 3.26-2.83l14.05-2.83C29.43 23.4 32 24.74 32 26.34v63.72c-.01 1.29-.26 2.2-3.26 2.83l-14.05 2.83Z" />
      <path d="M46.69 87.72C42.57 88.6 40 87.26 40 85.66V21.94c.02-1.29.26-2.2 3.26-2.83l14.05-2.83C61.43 15.4 64 16.74 64 18.34v63.72c-.01 1.29-.26 2.2-3.26 2.83l-14.05 2.83Z" />
      <path d="M89.31 8.28C93.43 7.4 96 8.74 96 10.34v10.84L78.06 44.5 96 66.78v7.28c-.01 1.29-.26 2.2-3.26 2.83l-14.05 2.83C74.57 80.6 72 79.27 72 77.66V13.94c.02-1.29.26-2.2 3.26-2.83l14.05-2.83Z" />
      {slot ? (
        <path
          className="mark-slot text-brand"
          d="M99.4 26.2 85.9 43.1a2.2 2.2 0 0 0 0 2.75L99.4 62a1.9 1.9 0 0 0 3.4-1.2V27.4a1.9 1.9 0 0 0-3.4-1.2Z"
        />
      ) : null}
    </svg>
  );
}
