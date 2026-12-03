"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { MEDIA, type Theme, THEME_KEY } from "@/lib/themeScript";

function isKnownTheme(x: string | null): x is Theme {
  return x === "terang" || x === "gelap" || x === "sistem";
}

type ThemeContextValue = {
  /** Pilihan orangnya. */
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** Yang benar-benar tampil sekarang — "sistem" sudah diputuskan. */
  dark: boolean;
};

const ThemeContext = createContext<ThemeContextValue>({ theme: "sistem", setTheme: () => {}, dark: false });

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Dimulai dari "sistem" dan dibaca sesudah dipasang, sama seperti bahasa:
  // di server tidak ada localStorage, dan membacanya saat render pertama
  // membuat isi server dan peramban berbeda.
  const [theme, setThemeState] = useState<Theme>("sistem");
  const [isSystemDark, setSystemDark] = useState(false);

  // Kelas di <html> baru disentuh SESUDAH pilihannya terbaca. Sebelum itu
  // keadaan awal di atas selalu "terang", dan menerapkannya akan mencabut
  // .dark yang sudah dipasang THEME_SCRIPT — kilatan putih sesaat, persis yang
  // dicegah skrip itu.
  const [isReady, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (isKnownTheme(saved)) setThemeState(saved);
    } catch {
      /* tanpa penyimpanan: ikut sistem */
    }

    const media = window.matchMedia(MEDIA);
    setSystemDark(media.matches);
    setReady(true);

    const handleSystemChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    media.addEventListener("change", handleSystemChange);

    return () => media.removeEventListener("change", handleSystemChange);
  }, []);

  const dark = theme === "gelap" || (theme === "sistem" && isSystemDark);

  useEffect(() => {
    if (!isReady) return;

    const html = document.documentElement;
    html.classList.toggle("dark", dark);
    html.style.colorScheme = dark ? "dark" : "light";
  }, [dark, isReady]);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    try {
      window.localStorage.setItem(THEME_KEY, t);
    } catch {
      /* diabaikan: pilihannya tetap berlaku sampai halaman ditutup */
    }
  }, []);

  return <ThemeContext.Provider value={{ theme, setTheme, dark }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
