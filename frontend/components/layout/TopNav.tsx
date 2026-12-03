"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, Globe, Menu, Monitor, Moon, Search, Sun } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { ProfileMenu } from "@/components/layout/ProfileMenu";
import { Badge } from "@/components/ui/primitives";
import { usePermissions } from "@/hooks/usePermissions";
import { useFolder } from "@/lib/folderContext";
import { useT } from "@/lib/i18n";
import { type Language, LANGUAGES } from "@/lib/language";
import { SEARCH_PAGES } from "@/lib/navigation";
import { useTheme } from "@/lib/theme";
import type { Theme } from "@/lib/themeScript";
import { cn, dateTimeOf } from "@/lib/utils";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { SearchHit } from "@/types/api";

const THEME_OPTIONS: { code: Theme; label: string; icon: typeof Sun }[] = [
  { code: "terang", label: "Terang", icon: Sun },
  { code: "gelap", label: "Gelap", icon: Moon },
  { code: "sistem", label: "Ikuti sistem", icon: Monitor },
];

/**
 * Bilah paling atas: nama produk, pencarian menyeluruh, bahasa, tema,
 * peringatan, dan profil.
 *
 * Lonceng membaca ringkasan peringatan sendiri, BUKAN isi dasbor: dasbor kini
 * milik satu folder, sedangkan lonceng harus bekerja di halaman mana pun —
 * termasuk halaman Tenant yang tidak punya folder sama sekali.
 */
export function TopNav({ onMenu }: { onMenu: () => void }) {
  const { t, tp, language, setLanguage } = useT();
  const router = useRouter();
  const client = useQueryClient();
  const folders = useFolder();
  const { theme, setTheme } = useTheme();
  const { can } = usePermissions();

  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");

  // SATU keadaan untuk semua menu, bukan satu boolean per menu: dengan
  // boolean terpisah, setiap menu baru harus ingat menutup semua menu lain,
  // dan menu yang lupa melakukannya tertinggal terbuka di bawah yang baru.
  type Menu = "language" | "theme" | "alerts" | "profile";
  const [menu, setMenu] = useState<Menu | null>(null);
  const toggle = (m: Menu) => setMenu((current) => (current === m ? null : m));

  const ThemeIcon = THEME_OPTIONS.find((p) => p.code === theme)?.icon ?? Monitor;
  const canSeeAlerts = can("alerts.read");

  const box = useRef<HTMLDivElement>(null);

  // Pencarian ditunda 250 ms. Tanpa jeda, mengetik "processes" mengirim
  // sembilan permintaan yang delapan di antaranya sudah tidak relevan begitu
  // jawabannya tiba.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedKeyword(keyword.trim()), 250);
    return () => clearTimeout(id);
  }, [keyword]);

  const result = useQuery({
    queryKey: ["search", debouncedKeyword],
    queryFn: () => OpenOrchestratorApi.search(debouncedKeyword),
    enabled: debouncedKeyword.length >= 2,
  });

  // Peran tanpa izin membaca peringatan tidak diberi lonceng sama sekali —
  // dan tidak ditanyai tiap sepuluh detik untuk dijawab 403.
  const summary = useQuery({
    queryKey: ["alerts", "ringkasan"],
    queryFn: OpenOrchestratorApi.alertSummary,
    refetchInterval: 10_000,
    enabled: canSeeAlerts,
  });

  const warning = summary.data?.recent ?? [];
  const unreadOnly = summary.data?.unread ?? 0;

  // Klik di luar dan Esc menutup menu. Menu yang hanya bisa ditutup dengan
  // mengklik tombolnya lagi akan tertinggal terbuka di belakang halaman.
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) setMenu(null);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenu(null);
    }

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  /**
   * Hasil yang tinggal di folder membuka foldernya LEBIH DULU: proses
   * "Tagihan" di folder Keuangan tidak akan terlihat di halaman Proses
   * selama yang terbuka masih folder Shared.
   */
  function open(hit: SearchHit) {
    setKeyword("");
    setDebouncedKeyword("");
    if (hit.folderId) folders.select(hit.folderId);
    router.push(SEARCH_PAGES[hit.page] ?? "/");
  }

  async function markAllRead() {
    await OpenOrchestratorApi.readAllAlerts();
    client.invalidateQueries({ queryKey: ["alerts"] });
  }

  return (
    <header ref={box} className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-card px-3 sm:px-4">
      <button
        type="button"
        onClick={onMenu}
        aria-label={t("Folder")}
        title={t("Folder")}
        className="rounded-md p-2 text-muted hover:bg-slate-100 hover:text-ink lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Di layar lebar, kolom merek selebar ini supaya kotak cari mulai tepat
          di atas tab pertama NavBar, dan ikon kaca pembesarnya segaris dengan
          ikon tab: 16 (px-4) + 224 (w-56) + 12 (gap-3) + 12 (ml-3) = 264 =
          256 (FolderSidebar w-64) + 8 (NavBar sm:px-2). Mengubah salah satu
          angka itu berarti mengubah yang lain juga. Pembungkusnya yang
          melebar, bukan Link-nya: ruang kosong di kanan nama tidak ikut bisa
          diklik. */}
      <div className="flex shrink-0 lg:w-56">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-md pr-2">
          <Logo size={32} className="shrink-0" />
          <span className="hidden text-[17px] font-semibold tracking-tight text-ink md:block">
            Open Orchestrator
          </span>
        </Link>
      </div>

      <div className="relative ml-1 min-w-0 max-w-xl flex-1 sm:ml-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder={t("Cari proses, robot, antrean...")}
          aria-label={t("Cari")}
          className="w-full rounded-md border border-line bg-canvas py-2 pl-9 pr-3 text-sm outline-none transition focus:border-brand focus:bg-card focus:ring-2 focus:ring-brand/15"
        />

        {debouncedKeyword.length >= 2 ? (
          <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-96 overflow-y-auto rounded-lg border border-line bg-card shadow-lg">
            {result.data?.length ? (
              result.data.map((h, i) => (
                <button
                  key={`${h.kind}-${h.label}-${i}`}
                  type="button"
                  onClick={() => open(h)}
                  className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-slate-50"
                >
                  {/* Jenisnya (Proses, Robot, ...) dari server berbahasa Indonesia,
                      dan kebetulan sama dengan label menu — jadi kamus yang sama
                      menerjemahkannya. */}
                  <span className="w-24 shrink-0 truncate text-xs font-medium text-muted">{t(h.kind)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{h.label}</span>
                    {h.folderId && h.kind !== "Folder" ? (
                      <span className="block truncate text-[11px] text-muted">{folders.getPathName(h.folderId)}</span>
                    ) : null}
                  </span>
                  <span className="max-w-[40%] truncate text-xs text-muted">{tp(h.detail)}</span>
                </button>
              ))
            ) : (
              <p className="px-4 py-3 text-sm text-muted">
                {result.isFetching ? t("Memuat...") : t("Tidak ada yang cocok.")}
              </p>
            )}
          </div>
        ) : null}
      </div>

      {/* ml-auto mendorong seluruh kelompok ini ke pojok kanan, seberapa pun
          lebar layarnya. */}
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {/* Bahasa */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggle("language")}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm text-ink hover:bg-slate-100"
            aria-label={t("Bahasa")}
            aria-expanded={menu === "language"}
          >
            <Globe className="h-4 w-4 text-muted" />
            {/* Kodenya hanya di layar lebar: di ponsel bilah atas terlalu sempit, dan globe saja sudah cukup dikenali. */}
            <span className="hidden uppercase sm:inline">{language}</span>
          </button>

          {menu === "language" ? (
            <div className="absolute right-0 z-50 mt-1 w-40 rounded-lg border border-line bg-card py-1 shadow-lg">
              {LANGUAGES.map((b) => (
                <button
                  key={b.code}
                  type="button"
                  onClick={() => {
                    setLanguage(b.code as Language);
                    setMenu(null);
                  }}
                  className={cn(
                    "block w-full px-4 py-2 text-left text-sm hover:bg-slate-50",
                    b.code === language && "font-semibold text-brand",
                  )}
                >
                  {b.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Tema */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggle("theme")}
            className="rounded-md p-2 text-muted hover:bg-slate-100 hover:text-ink"
            aria-label={t("Tampilan")}
            title={t("Tampilan")}
            aria-expanded={menu === "theme"}
          >
            <ThemeIcon className="h-[18px] w-[18px]" />
          </button>

          {menu === "theme" ? (
            <div role="menu" className="absolute right-0 z-50 mt-1 w-56 rounded-lg border border-line bg-card py-1 shadow-lg">
              <p className="px-4 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">{t("Tampilan")}</p>
              {THEME_OPTIONS.map((p) => (
                <button
                  key={p.code}
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === p.code}
                  onClick={() => {
                    setTheme(p.code);
                    setMenu(null);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm hover:bg-slate-50",
                    theme === p.code ? "font-semibold text-brand" : "text-ink",
                  )}
                >
                  <p.icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{t(p.label)}</span>
                  {theme === p.code ? <Check className="h-4 w-4 shrink-0" /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Peringatan */}
        {canSeeAlerts ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => toggle("alerts")}
              className="relative rounded-md p-2 hover:bg-slate-100"
              aria-label={t("Peringatan Terbaru")}
              aria-expanded={menu === "alerts"}
            >
              <Bell className="h-5 w-5 text-muted" />
              {unreadOnly > 0 ? (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">
                  {unreadOnly > 99 ? "99+" : unreadOnly}
                </span>
              ) : null}
            </button>

            {menu === "alerts" ? (
              <div className="absolute right-0 z-50 mt-1 w-96 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-card shadow-lg">
                <div className="flex items-center justify-between border-b border-line px-4 py-2">
                  <span className="text-sm font-semibold">{t("Peringatan Terbaru")}</span>
                  {unreadOnly > 0 ? (
                    <button type="button" onClick={markAllRead} className="text-xs text-brand hover:underline">
                      {t("Tandai semua dibaca")}
                    </button>
                  ) : null}
                </div>

                <div className="max-h-80 overflow-y-auto">
                  {warning.length ? (
                    warning.map((a) => (
                      <div
                        key={a.id}
                        className={cn("border-b border-line/70 px-4 py-2.5 last:border-0", !a.isRead && "bg-blue-50/40")}
                      >
                        <p className="flex items-center gap-2 text-sm font-medium text-ink">
                          <Badge value={a.severity.toUpperCase()} />
                          <span className="min-w-0">{tp(a.title)}</span>
                        </p>
                        {a.message ? <p className="mt-0.5 text-xs text-muted">{tp(a.message)}</p> : null}
                        <p className="mt-1 text-[11px] text-muted">{dateTimeOf(a.createdAt)}</p>
                      </div>
                    ))
                  ) : (
                    <p className="px-4 py-6 text-center text-sm text-muted">{t("Belum ada data.")}</p>
                  )}
                </div>

                <Link
                  href="/tenant/alerts"
                  onClick={() => setMenu(null)}
                  className="block border-t border-line px-4 py-2 text-center text-xs font-medium text-brand hover:bg-slate-50"
                >
                  {t("Lihat semua peringatan")}
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mx-1.5 hidden h-8 w-px bg-line sm:block" aria-hidden="true" />

        <ProfileMenu expanded={menu === "profile"} onToggle={() => toggle("profile")} onClose={() => setMenu(null)} />
      </div>
    </header>
  );
}
