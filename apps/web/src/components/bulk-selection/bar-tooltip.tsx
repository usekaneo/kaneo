import type { ReactElement } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/use-media-query";

type BarTooltipProps = {
  label: string;
  children: ReactElement;
};

export function BarTooltip({ label, children }: BarTooltipProps) {
  const compact = useMediaQuery("(max-width: 1023px)");
  if (!compact) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}
