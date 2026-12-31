import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { LabelCustomColor } from "@/components/settings/labels/label-custom-color";
import { Button } from "@/components/ui/button";
import { toHexLabelColor } from "@/lib/label-color";

type LabelCustomColorFormProps = {
  onSelect: (color: string) => void;
};

export function LabelCustomColorForm({ onSelect }: LabelCustomColorFormProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // React bubbles this through the popover portal to the task form.
    event.stopPropagation();

    const color = toHexLabelColor(value);
    if (color) onSelect(color);
    else setError(t("settings:workspaceLabels.colorInvalid"));
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="space-y-2 border-border border-t p-2"
    >
      <LabelCustomColor
        value={value}
        error={error}
        onChange={(next) => {
          setValue(next);
          setError("");
        }}
      />
      {value ? (
        <Button type="submit" size="sm" className="w-full">
          {t("settings:workspaceLabels.useColor")}
        </Button>
      ) : null}
    </form>
  );
}
