"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isKnownLanguage, type Language, setActiveLanguage, translate, translateMessage } from "@/lib/language";

type I18nContextValue = {
  language: Language;
  setLanguage: (b: Language) => void;
  /** Teks antarmuka; {0}, {1}, ... diisi dari nilai sesudahnya. */
  t: (text: string, ...value: (string | number)[]) => string;
  /** Teks dari server: galat, peringatan, keterangan pekerjaan, catatan. */
  tp: (text: string | null | undefined) => string;
};

const I18nContext = createContext<I18nContextValue>({
  language: "id",
  setLanguage: () => {},
  t: (s, ...value) => translate("id", s, value),
  tp: (s) => s ?? "",
});

const STORAGE_KEY = "openorchestrator.bahasa";

export function I18nProvider({ children }: { children: ReactNode }) {
  // Dimulai dari "id" di server DAN di render pertama peramban.
  //
  // Membaca localStorage langsung saat useState akan membuat HTML server
  // (selalu "id") berbeda dari render pertama klien, dan React menolaknya
  // sebagai hydration mismatch. Jadi pilihannya dipasang sesudah pemasangan.
  const [language, setLanguageState] = useState<Language>("id");

  // Diset SAAT render, bukan di efek: anak-anak yang dirender dalam putaran
  // yang sama — tabel dengan tanggalnya — harus sudah memakai bahasa baru,
  // bukan tertinggal satu putaran di bahasa lama.
  setActiveLanguage(language);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isKnownLanguage(saved)) setLanguageState(saved);
    } catch {
      // Peramban yang melarang penyimpanan tetap boleh memakai OpenOrchestrator;
      // yang hilang cuma ingatan pilihan bahasanya.
    }
  }, []);

  // Pembaca layar dan terjemahan otomatis peramban membaca lang di <html>;
  // tanpa ini keduanya mengira halaman berbahasa Inggris masih Indonesia.
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((b: Language) => {
    setLanguageState(b);
    try {
      window.localStorage.setItem(STORAGE_KEY, b);
    } catch {
      /* diabaikan, alasannya sama dengan di atas */
    }
  }, []);

  const t = useCallback(
    (text: string, ...value: (string | number)[]) => translate(language, text, value),
    [language],
  );

  const tp = useCallback((text: string | null | undefined) => translateMessage(language, text), [language]);

  const content = useMemo(() => ({ language, setLanguage, t, tp }), [language, setLanguage, t, tp]);

  return <I18nContext.Provider value={content}>{children}</I18nContext.Provider>;
}

export function useT() {
  return useContext(I18nContext);
}
