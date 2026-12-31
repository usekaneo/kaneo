import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { toHexLabelColor } from "@/lib/label-color";

const PICKER_START_COLOR = "#3b82f6";

type LabelCustomColorProps = {
  value: string;
  error: string;
  onChange: (value: string) => void;
};

export function LabelCustomColor({
  value,
  error,
  onChange,
}: LabelCustomColorProps) {
  const { t } = useTranslation();
  const errorId = useId();

  return (
    <div className="space-y-2 pt-1">
      <div className="flex items-center gap-2.5">
        <input
          type="color"
          aria-label={t("settings:workspaceLabels.pickColor")}
          title={t("settings:workspaceLabels.pickColor")}
          value={toHexLabelColor(value) ?? PICKER_START_COLOR}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            "size-6 shrink-0 cursor-pointer appearance-none overflow-hidden rounded-full border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:border-0",
            value
              ? "ring-2 ring-foreground/70 ring-offset-2 ring-offset-popover"
              : "bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] [&::-moz-color-swatch]:opacity-0 [&::-webkit-color-swatch]:opacity-0",
          )}
        />
        <Input
          aria-label={t("settings:workspaceLabels.customColor")}
          value={value}
          placeholder={t("settings:workspaceLabels.customColorPlaceholder")}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error ? (
        <p id={errorId} className="text-destructive-foreground text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}
