import { MoonIcon, SunIcon } from "lucide-react";
import { useContext, useId } from "react";
import { useTranslation } from "react-i18next";
import { ResolvedTheme } from "@/components/providers/theme-provider/resolved-theme";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useUserPreferencesStore } from "@/store/user-preferences";

export function ThemeToggleDropdown() {
  const { t } = useTranslation();
  const checked = useContext(ResolvedTheme) === "light";
  const setTheme = useUserPreferencesStore((state) => state.setTheme);
  const id = useId();

  return (
    <div>
      <div className="relative inline-grid h-7 grid-cols-[1fr_1fr] items-center font-medium text-sm">
        <Switch
          checked={checked}
          className="peer absolute inset-0 h-[inherit] w-auto rounded-full bg-input/50 data-checked:bg-input/50 data-unchecked:bg-input/50 [&_[data-slot=switch-thumb]]:h-full [&_[data-slot=switch-thumb]]:w-1/2 [&_[data-slot=switch-thumb]]:rounded-full [&_[data-slot=switch-thumb]]:transition-transform [&_[data-slot=switch-thumb]]:duration-300 [&_[data-slot=switch-thumb]]:ease-out [&_[data-slot=switch-thumb]]:data-checked:translate-x-full [&_[data-slot=switch-thumb]]:rtl:data-checked:-translate-x-full"
          id={id}
          onCheckedChange={(light) => setTheme(light ? "light" : "dark")}
        />
        <span className="pointer-events-none relative ms-0.5 flex min-w-7 items-center justify-center text-center peer-data-[state=checked]:text-muted-foreground/70">
          <MoonIcon aria-hidden="true" size={13} />
        </span>
        <span className="pointer-events-none relative me-0.5 flex min-w-7 items-center justify-center text-center peer-data-[state=unchecked]:text-muted-foreground/70">
          <SunIcon aria-hidden="true" size={13} />
        </span>
      </div>
      <Label className="sr-only" htmlFor={id}>
        {t("settings:preferencesPage.themeLight")}
      </Label>
    </div>
  );
}
