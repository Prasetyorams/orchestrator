"use client";

import { type ComponentType, type ReactNode, useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Download, KeyRound, Laptop, LogOut, UserCog } from "lucide-react";
import { AssistantDialog, PasswordDialog, ProfileDialog } from "@/components/layout/ProfileDialogs";
import { rolesOf } from "@/components/ui/RoleBadges";
import { signOut } from "@/features/session/session";
import { safeInstallerUrl, STUDIO_INSTALLER_KEY } from "@/features/settings/studioInstaller";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

/**
 * Menu profil di pojok kanan bilah atas: siapa yang sedang masuk, ubah
 * profil, ubah kata sandi, unduh Open Studio (kalau admin sudah mengisi
 * tautannya, V37), dan keluar.
 *
 * Keadaan terbuka-tertutupnya milik TopNav, bukan milik menu ini sendiri:
 * hanya satu menu di bilah atas yang boleh terbuka sekaligus, dan yang tahu
 * menu mana yang sedang terbuka hanyalah induknya.
 */
export function ProfileMenu({
  expanded,
  onToggle,
  onClose,
}: {
  expanded: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const me = useQuery({ queryKey: ["me"], queryFn: OpenOrchestratorApi.me });
  // Tautan installer Studio (V37): setiap pengguna yang sudah masuk boleh membacanya.
  const installer = useQuery({ queryKey: STUDIO_INSTALLER_KEY, queryFn: OpenOrchestratorApi.studioInstaller, staleTime: 5 * 60_000 });
  const installerUrl = safeInstallerUrl(installer.data?.url);
  const [dialog, setDialog] = useState<"profile" | "password" | "assistant" | null>(null);

  // Stabil, bukan fungsi baru tiap render. Dialog menjalankan ulang efek
  // fokusnya setiap kali onClose berganti, dan TopNav dirender ulang tiap
  // sepuluh detik oleh data dasbor — tanpa ini kursor melompat ke isian
  // pertama di tengah orang mengetik.
  const closeDialog = useCallback(() => setDialog(null), []);

  const name = me.data?.displayName || me.data?.username || "...";
  // V35: semua peran, peran utama lebih dulu.
  const roleText = me.data ? rolesOf(me.data).join(", ") : "";

  function open(d: "profile" | "password" | "assistant") {
    onClose();
    setDialog(d);
  }

  // Sesi dicabut di server, bukan hanya token dibuang dari peramban (V18).
  function signOutNow() {
    void signOut("manual");
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-haspopup="menu"
        aria-expanded={expanded}
        aria-label={t("Menu profil")}
        className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition hover:bg-slate-100"
      >
        <Initials name={name} />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block max-w-[10rem] truncate text-sm font-medium text-ink">{name}</span>
          <span className="block max-w-[10rem] truncate text-[11px] text-muted" title={roleText}>{roleText}</span>
        </span>
        <ChevronDown className={cn("hidden h-4 w-4 text-muted transition sm:block", expanded && "rotate-180")} />
      </button>

      {expanded ? (
        <div role="menu" className="absolute right-0 z-40 mt-1 w-72 rounded-lg border border-line bg-card py-1 shadow-lg">
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <Initials name={name} large />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold text-ink">{name}</p>
              <p className="mt-0.5 truncate text-xs text-muted">
                @{me.data?.username ?? ""} · {roleText}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted">
                {me.data?.email || t("Belum ada surel")}
              </p>
            </div>
          </div>

          <MenuItem icon={UserCog} onClick={() => open("profile")}>
            {t("Ubah profil")}
          </MenuItem>
          <MenuItem icon={KeyRound} onClick={() => open("password")}>
            {t("Ubah kata sandi")}
          </MenuItem>
          <MenuItem icon={Laptop} onClick={() => open("assistant")}>
            {t("Open Assistant tersambung")}
          </MenuItem>
          {installerUrl ? (
            // Tautan biasa, bukan tombol: berkasnya di luar Orchestrator, dibuka di tab baru.
            <a
              role="menuitem"
              href={installerUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-ink hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-muted" />
              {t("Unduh Open Studio")}
            </a>
          ) : null}

          <div className="my-1 border-t border-line" />

          <MenuItem icon={LogOut} onClick={signOutNow} isDanger>
            {t("Keluar")}
          </MenuItem>
        </div>
      ) : null}

      {/* Dipasang saat dibuka, bukan sekadar disembunyikan: isian mulai dari
          nilai yang tersimpan setiap kali, bukan dari ketikan yang ditinggal
          waktu dialog terakhir ditutup. */}
      {dialog === "profile" && me.data ? <ProfileDialog initial={me.data} onClose={closeDialog} /> : null}
      {dialog === "password" ? <PasswordDialog username={me.data?.username} onClose={closeDialog} /> : null}
      {dialog === "assistant" ? <AssistantDialog onClose={closeDialog} /> : null}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  onClick,
  isDanger,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  onClick: () => void;
  isDanger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm hover:bg-slate-50",
        isDanger ? "text-danger" : "text-ink",
      )}
    >
      <Icon className={cn("h-4 w-4", isDanger ? "text-danger" : "text-muted")} />
      {children}
    </button>
  );
}

/**
 * Dua huruf dari nama: huruf pertama dua kata pertama, atau dua huruf pertama
 * kalau namanya satu kata. "OpenOrchestrator Admin" menjadi FA, bukan FO.
 */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";

  const character = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
  return character.toUpperCase();
}

function Initials({ name, large }: { name: string; large?: boolean }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-brand font-semibold text-white",
        large ? "h-10 w-10 text-sm" : "h-8 w-8 text-xs",
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
