import { useState, useEffect } from "react";

export function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark" | "auto" | any>(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("saldo_theme");
      if (stored === "system") return "auto";
      return (stored as "light" | "dark" | "auto") || "auto";
    }
    return "auto";
  });

  /** Motyw widoczny na ekranie, także gdy wybrano „auto”. */
  const [isDark, setIsDark] = useState(false);

  const handleThemeChange = (newTheme: "light" | "dark" | "auto") => {
    setTheme(newTheme);
    localStorage.setItem("saldo_theme", newTheme);
  };

  useEffect(() => {
    const systemDark = window.matchMedia?.("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const dark = theme === "dark" || (theme === "auto" && Boolean(systemDark?.matches));
      document.documentElement.classList.toggle("dark", dark);
      setIsDark(dark);
    };
    applyTheme();

    if (theme !== "auto" || !systemDark) return;
    systemDark.addEventListener("change", applyTheme);
    return () => systemDark.removeEventListener("change", applyTheme);
  }, [theme]);

  return { theme, isDark, handleThemeChange };
}
