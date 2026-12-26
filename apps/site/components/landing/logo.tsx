import Image from "next/image";
import { cn } from "@/lib/utils";

/** Follows the theme, except on the brand-coloured surface, which is always light. */
export function Logo({ onBrand = false }: { onBrand?: boolean }) {
  return (
    <>
      <Image
        alt=""
        className={cn("h-7 w-auto", !onBrand && "dark:hidden")}
        height={104}
        loading="eager"
        src="/logo-dark.svg"
        width={450}
      />
      {onBrand ? null : (
        <Image
          alt=""
          className="hidden h-7 w-auto dark:block"
          height={104}
          loading="eager"
          src="/logo-light.svg"
          width={450}
        />
      )}
    </>
  );
}
