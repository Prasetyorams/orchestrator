"use client";

import { Check, Circle } from "lucide-react";
import { useT } from "@/lib/i18n";
import { passwordRules } from "@/lib/passwordPolicy";
import { cn } from "@/lib/utils";

/**
 * Daftar syarat kata sandi yang tercentang sambil orang mengetik.
 *
 * Diletakkan SESUDAH LabeledInput, bukan di dalamnya: LabeledInput adalah
 * <label>, dan daftar tidak boleh berada di dalam label. Isian sandinya
 * merujuk ke daftar ini lewat aria-describedby={id}.
 */
export function PasswordRules({ id, password, username }: { id: string; password: string; username?: string }) {
  const { t } = useT();

  return (
    <ul id={id} aria-label={t("Syarat kata sandi")} className="-mt-1 mb-3 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
      {passwordRules(password, username).map((rule) => (
        <li key={rule.label} className={cn("flex items-center gap-1.5", rule.met ? "text-ok" : "text-muted")}>
          {rule.met ? (
            <Check size={14} strokeWidth={3} aria-hidden="true" className="shrink-0" />
          ) : (
            <Circle size={12} aria-hidden="true" className="mx-px shrink-0" />
          )}
          <span>{t(rule.label)}</span>
          <span className="sr-only">— {rule.met ? t("terpenuhi") : t("belum terpenuhi")}</span>
        </li>
      ))}
    </ul>
  );
}
