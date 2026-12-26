import { Moon, Sun } from "lucide-react";
import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ResolvedTheme } from "@/components/providers/theme-provider/resolved-theme";
import { useUserPreferencesStore } from "@/store/user-preferences";

export function ThemeToggle() {
  const { t } = useTranslation();
  const theme = useContext(ResolvedTheme);
  const setTheme = useUserPreferencesStore((state) => state.setTheme);

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className="h-8 w-8 p-0"
      aria-label={
        theme === "dark"
          ? t("publicProject:theme.switchToLight")
          : t("publicProject:theme.switchToDark")
      }
    >
      {theme === "dark" ? (
        <Sun className="w-3.5 h-3.5" />
      ) : (
        <Moon className="w-3.5 h-3.5" />
      )}
    </Button>
  );
}
