"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FolderRequired, PageHeading } from "@/components/layout/PageLayout";
import { ErrorNotice } from "@/components/ui/primitives";
import { GeneralTab } from "@/features/folders/FolderGeneralTab";
import { MachinesTab } from "@/features/folders/FolderMachinesTab";
import { RobotsTab } from "@/features/folders/FolderRobotsTab";
import { UsersTab } from "@/features/folders/FolderUsersTab";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode } from "@/types/api";

type Tab = "umum" | "robot" | "mesin" | "pengguna";

/**
 * Setelan folder yang sedang dibuka: namanya, dan siapa yang bekerja di sana —
 * robot yang mengambil pekerjaannya, mesin tempat pekerjaannya boleh
 * berjalan, dan pengguna yang boleh melihatnya.
 */
export function FolderSettingsPage() {
  return <FolderRequired>{(folder) => <SettingsContent folder={folder} />}</FolderRequired>;
}

function SettingsContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const [tab, setTab] = useState<Tab>("umum");

  // Kartu "Users" dan "Machines" di Beranda membuka tab yang sesuai lewat
  // ?tab=. Dibaca sekali lewat window: useSearchParams menuntut pembungkus
  // Suspense di seluruh halaman hanya untuk satu nilai awal ini.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (requested === "robot" || requested === "mesin" || requested === "pengguna" || requested === "umum") setTab(requested);
  }, []);

  const members = useQuery({
    queryKey: ["folderMembers", folder.id],
    queryFn: () => OpenOrchestratorApi.folderMembers(folder.id),
  });

  const machine = useQuery({
    queryKey: ["folderMachines", folder.id],
    queryFn: () => OpenOrchestratorApi.folderMachines(folder.id),
    // Status mesin berubah tanpa ada yang mengubah apa pun di halaman ini.
    refetchInterval: tab === "mesin" ? 15_000 : false,
  });

  const tabs: { code: Tab; label: string }[] = [
    { code: "umum", label: "Umum" },
    { code: "robot", label: "Robot" },
    { code: "mesin", label: "Mesin" },
    // Folder Saya hanya milik pemiliknya: tidak ada pengguna lain untuk ditugaskan.
    ...(folder.personal ? [] : [{ code: "pengguna" as Tab, label: "Pengguna" }]),
  ];

  return (
    <div>
      <PageHeading title={t("Setelan")} />

      <nav aria-label={t("Bagian")} className="mb-5 flex gap-1 border-b border-line">
        {tabs.map((x) => (
          <button
            key={x.code}
            type="button"
            onClick={() => setTab(x.code)}
            aria-current={tab === x.code ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm transition",
              tab === x.code
                ? "border-brand font-medium text-brand"
                : "border-transparent text-muted hover:border-slate-300 hover:text-ink",
            )}
          >
            {t(x.label)}
            {x.code === "robot" && members.data ? ` (${members.data.robots.length})` : ""}
            {x.code === "mesin" && machine.data ? ` (${machine.data.length})` : ""}
            {x.code === "pengguna" && members.data ? ` (${members.data.users.length})` : ""}
          </button>
        ))}
      </nav>

      <ErrorNotice message={members.isError ? errorText(members.error) : ""} className="mb-4" />

      {tab === "umum" ? <GeneralTab folder={folder} /> : null}
      {tab === "robot" && members.data ? <RobotsTab folder={folder} members={members.data} /> : null}
      {tab === "mesin" ? (
        <>
          <ErrorNotice message={machine.isError ? errorText(machine.error) : ""} className="mb-4" />
          {members.data && machine.data ? <MachinesTab folder={folder} members={members.data} machine={machine.data} /> : null}
        </>
      ) : null}
      {tab === "pengguna" && members.data && !folder.personal ? (
        <UsersTab folder={folder} members={members.data} />
      ) : null}
    </div>
  );
}
