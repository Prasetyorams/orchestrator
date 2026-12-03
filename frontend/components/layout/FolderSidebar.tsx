"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronRight, Folder, FolderLock, FolderOpen, FolderPlus, Search, X } from "lucide-react";
import { IconButton } from "@/components/ui/primitives";
import { FolderDialog } from "@/features/folders/FolderDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useFolder } from "@/lib/folderContext";
import { useT } from "@/lib/i18n";
import { getContextFor, getLastPath, getVisibleTabs, TENANT_TABS } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode } from "@/types/api";

const EXPANDED_KEY = "openorchestrator.folder.terbuka";

/**
 * Bilah kiri: penyewa di puncaknya, lalu Folder Saya, pencarian, dan pohon
 * folder bersama. Di sinilah KONTEKS dipilih, seperti Orchestrator:
 *
 * - Mengklik penyewa membuka pengelolaan penyewa (tab Tenant).
 * - Mengklik sebuah folder membuka isi folder itu. Memilih folder MENGGANTI
 *   isi seluruh halaman folder — dasbor, proses, antrean, dan seterusnya —
 *   karena semuanya membaca folder yang sama dari FolderProvider.
 *
 * Berpindah konteks kembali ke halaman terakhir di konteks itu: dari daftar
 * pengguna, mengklik sebuah folder membuka lagi halaman folder yang tadi
 * ditinggalkan, bukan selalu Beranda.
 *
 * Di layar sempit bilah ini menjadi laci yang dibuka tombol menu di bilah
 * atas, supaya isi halaman tidak terjepit selebar dua ratus piksel.
 */
export function FolderSidebar({ expanded, onClose }: { expanded: boolean; onClose: () => void }) {
  const { t, tp } = useT();
  const pathname = usePathname();
  const router = useRouter();
  const { tree, folder, select, openPersonal, isLoading, error, canAdminister, path } = useFolder();
  const { can } = usePermissions();
  const me = useQuery({ queryKey: ["me"], queryFn: OpenOrchestratorApi.me, staleTime: 30_000 });

  const context = getContextFor(pathname);

  // Penyewa bisa dibuka kalau setidaknya satu tab Tenant boleh dibuka. Yang
  // tidak boleh tetap melihat NAMA penyewanya — itu tetap keterangan yang
  // berguna — tapi sebagai tulisan, bukan tombol.
  const tenantTab = getVisibleTabs(TENANT_TABS, can);
  const tenantName = me.data?.tenantDisplayName || me.data?.tenantName || "Tenant";

  const [searchText, setSearchText] = useState("");
  const [opened, setOpened] = useState<Set<string> | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [personalError, setPersonalError] = useState("");

  const folders = useMemo(() => tree?.folders ?? [], [tree?.folders]);

  const childrenByParent = useMemo(() => {
    const existing = new Set(folders.map((f) => f.id));
    const lookup = new Map<string | null, FolderNode[]>();

    for (const f of folders) {
      const parent = f.parentId && existing.has(f.parentId) ? f.parentId : null;
      const list = lookup.get(parent);
      if (list) list.push(f);
      else lookup.set(parent, [f]);
    }

    for (const list of lookup.values()) {
      list.sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
      );
    }

    return lookup;
  }, [folders]);

  // Cabang yang terbuka diingat per peramban. Belum ada ingatan berarti
  // semuanya terbuka: pohon yang tertutup rapat pada kunjungan pertama
  // menyembunyikan justru folder yang sedang dicari.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(EXPANDED_KEY);
      if (saved) setOpened(new Set(JSON.parse(saved) as string[]));
    } catch {
      /* diabaikan */
    }
  }, []);

  // Leluhur folder yang terpilih selalu dibuka SEKALI saat foldernya
  // berganti, supaya pilihannya terlihat — tapi tetap boleh ditutup sesudahnya.
  useEffect(() => {
    if (!folder || !opened) return;

    const ancestors = path(folder.id).slice(0, -1).map((f) => f.id);
    if (ancestors.every((id) => opened.has(id))) return;

    setOpened(new Set([...opened, ...ancestors]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder?.id]);

  function toggleFolder(id: string) {
    const current = opened ?? new Set(folders.map((f) => f.id));
    const nextValue = new Set(current);

    if (nextValue.has(id)) nextValue.delete(id);
    else nextValue.add(id);

    setOpened(nextValue);
    try {
      window.localStorage.setItem(EXPANDED_KEY, JSON.stringify([...nextValue]));
    } catch {
      /* diabaikan */
    }
  }

  function selectFolder(id: string) {
    select(id);
    onClose();
    if (context === "tenant") router.push(getLastPath("folder"));
  }

  async function selectPersonal() {
    setPersonalError("");
    try {
      await openPersonal();
      onClose();
      if (context === "tenant") router.push(getLastPath("folder"));
    } catch (e) {
      setPersonalError(errorText(e));
    }
  }

  function openTenant() {
    onClose();
    if (context === "tenant") return;

    // Halaman Tenant terakhir kalau pernah ada; "/tenant" berarti belum, dan
    // yang dibuka tab pertama yang boleh.
    const lastPath = getLastPath("tenant");
    router.push(lastPath !== "/tenant" ? lastPath : (tenantTab[0]?.href ?? "/tenant"));
  }

  // Pencarian menampilkan folder yang cocok BESERTA leluhurnya, supaya
  // "Tagihan" yang ditemukan tetap terlihat berada di dalam "Keuangan".
  const keyword = searchText.trim().toLowerCase();

  const visibleIds = useMemo(() => {
    if (!keyword) return null;

    const byId = new Map(folders.map((f) => [f.id, f]));
    const result = new Set<string>();

    for (const f of folders) {
      if (!f.name.toLowerCase().includes(keyword)) continue;

      for (let x: FolderNode | undefined = f; x && !result.has(x.id); x = x.parentId ? byId.get(x.parentId) : undefined) {
        result.add(x.id);
      }
    }

    return result;
  }, [folders, keyword]);

  const isPersonalSelected = context === "folder" && !!folder?.personal;

  // Fungsi biasa, BUKAN komponen: komponen yang ditulis di dalam komponen lain
  // menjadi jenis baru di setiap render, dan React membongkar lalu memasang
  // ulang seluruh pohonnya — fokus papan ketik ikut hilang.
  function renderNode(node: FolderNode, depth: number): ReactNode {
    const childFolders = (childrenByParent.get(node.id) ?? []).filter((f) => !visibleIds || visibleIds.has(f.id));
    const hasChildren = childFolders.length > 0;
    const isExpanded = visibleIds ? true : opened ? opened.has(node.id) : true;
    const isSelected = context === "folder" && folder?.id === node.id;
    const isAccessible = node.accessible !== false;
    const matches = !!keyword && node.name.toLowerCase().includes(keyword);

    return (
      <li key={node.id} role="treeitem" aria-expanded={hasChildren ? isExpanded : undefined} aria-selected={isSelected}>
        <div
          className={cn(
            "flex items-center gap-0.5 border-l-[3px] pr-2",
            isSelected ? "border-brand bg-brandSoft" : "border-transparent hover:bg-slate-50",
          )}
          style={{ paddingLeft: 6 + depth * 14 }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleFolder(node.id)}
              aria-label={isExpanded ? t("Tutup cabang") : t("Buka cabang")}
              className="rounded p-0.5 text-muted hover:bg-slate-200/70 hover:text-ink"
              disabled={!!visibleIds}
            >
              <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", isExpanded && "rotate-90")} />
            </button>
          ) : (
            <span className="w-[18px] shrink-0" aria-hidden="true" />
          )}

          <button
            type="button"
            onClick={() => isAccessible && selectFolder(node.id)}
            disabled={!isAccessible}
            title={isAccessible ? tp(node.description) || node.name : t("Anda tidak ditugaskan ke folder ini.")}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2 py-[7px] pl-1 text-left text-sm",
              isSelected ? "font-semibold text-brand" : "text-ink",
              !isAccessible && "cursor-default text-muted",
            )}
          >
            {isSelected ? (
              <FolderOpen className="h-4 w-4 shrink-0" />
            ) : (
              <Folder className={cn("h-4 w-4 shrink-0", isAccessible ? "text-ink/70" : "text-muted/60")} />
            )}
            <span className={cn("truncate", matches && "rounded bg-amber-100 px-0.5")}>{node.name}</span>
          </button>
        </div>

        {hasChildren && isExpanded ? (
          <ul role="group">
            {childFolders.map((f) => renderNode(f, depth + 1))}
          </ul>
        ) : null}
      </li>
    );
  }

  const root = (childrenByParent.get(null) ?? []).filter((f) => !visibleIds || visibleIds.has(f.id));

  return (
    <>
      {expanded ? (
        <div className="fixed inset-0 z-30 bg-black/30 dark:bg-black/50 lg:hidden" onClick={onClose} aria-hidden="true" />
      ) : null}

      <aside
        aria-label={t("Folder")}
        className={cn(
          "z-40 flex w-64 shrink-0 flex-col border-r border-line bg-card",
          "max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:shadow-xl max-lg:transition-transform",
          expanded ? "max-lg:translate-x-0" : "max-lg:-translate-x-full",
        )}
      >
        <div className="flex items-center gap-1 border-b border-line px-1 py-2">
          {tenantTab.length ? (
            <button
              type="button"
              onClick={openTenant}
              aria-current={context === "tenant" ? "page" : undefined}
              title={t("Pengelolaan penyewa: folder, pengguna, robot, paket, peringatan, audit, setelan.")}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2.5 rounded-md border-l-[3px] px-3 py-2 text-left text-sm",
                context === "tenant"
                  ? "border-brand bg-brandSoft font-semibold text-brand"
                  : "border-transparent text-ink hover:bg-slate-50",
              )}
            >
              <Building2 className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{tenantName}</span>
              <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted">Tenant</span>
            </button>
          ) : (
            <p className="flex min-w-0 flex-1 items-center gap-2.5 px-4 py-2 text-sm text-muted">
              <Building2 className="h-4 w-4 shrink-0" />
              <span className="truncate">{tenantName}</span>
            </p>
          )}

          <span className="lg:hidden">
            <IconButton label={t("Tutup")} onClick={onClose}>
              <X size={17} />
            </IconButton>
          </span>
        </div>

        <div className="flex items-center justify-between px-4 pb-1 pt-3">
          <h2 className="text-[15px] font-semibold text-ink">{t("Folder")}</h2>

          {canAdminister ? (
            <IconButton label={t("Folder baru")} onClick={() => setNewValue(true)}>
              <FolderPlus size={17} />
            </IconButton>
          ) : null}
        </div>

        <div className="border-l-[3px] border-transparent px-1">
          <button
            type="button"
            onClick={selectPersonal}
            aria-pressed={isPersonalSelected}
            title={t("Folder pribadi: hanya Anda yang melihatnya.")}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm",
              isPersonalSelected ? "bg-brandSoft font-semibold text-brand" : "text-ink hover:bg-slate-50",
            )}
          >
            <FolderLock className="h-4 w-4 shrink-0" />
            {t("Folder Saya")}
          </button>
          {personalError ? <p className="px-3 pb-1 text-xs text-danger">{personalError}</p> : null}
        </div>

        <div className="px-3 pb-2 pt-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t("Cari folder...")}
              aria-label={t("Cari folder...")}
              className="w-full rounded-md border border-line bg-card py-1.5 pl-8 pr-2 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
          </div>
        </div>

        <nav className="thin-scroll min-h-0 flex-1 overflow-y-auto pb-4">
          {isLoading ? (
            <p className="px-4 py-2 text-sm text-muted">{t("Memuat...")}</p>
          ) : error ? (
            <p className="px-4 py-2 text-sm text-danger">{t("Daftar folder tidak bisa diambil.")}</p>
          ) : root.length ? (
            <ul role="tree" aria-label={t("Folder")}>
              {root.map((f) => renderNode(f, 0))}
            </ul>
          ) : (
            <p className="px-4 py-2 text-sm text-muted">
              {keyword ? t("Tidak ada folder yang cocok.") : t("Anda belum ditugaskan ke folder bersama mana pun.")}
            </p>
          )}
        </nav>
      </aside>

      {newValue ? (
        <FolderDialog
          initialParent={null}
          onClose={() => setNewValue(false)}
          onDone={(id) => selectFolder(id)}
        />
      ) : null}
    </>
  );
}
