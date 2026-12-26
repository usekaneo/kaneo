import { useEffect, type ReactNode } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useUserPreferencesStore } from "@/store/user-preferences";
import { ResolvedTheme } from "./resolved-theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = useUserPreferencesStore((state) => state.theme);
  const dark = useMediaQuery(
    preference === "system" ? "(prefers-color-scheme: dark)" : null,
  );
  const theme =
    preference === "system" ? (dark ? "dark" : "light") : preference;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
  }, [theme]);

  return (
    <ResolvedTheme.Provider value={theme}>{children}</ResolvedTheme.Provider>
  );
}
