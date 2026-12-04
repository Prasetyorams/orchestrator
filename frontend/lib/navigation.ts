import {
  AppWindow,
  Bell,
  Bot,
  ChartNoAxesColumn,
  Cog,
  CopyPlus,
  Folders,
  History,
  House,
  Library,
  type LucideIcon,
  Package,
  PlugZap,
  Settings,
  Users,
} from "lucide-react";

/**
 * Susunan menu, seperti Orchestrator: dua KONTEKS — Tenant dan folder — dan
 * tab fitur yang isinya bergantung pada konteks itu. Konteksnya dipilih di
 * bilah kiri: penyewa di puncaknya, folder di bawahnya.
 *
 * - Konteks folder: semua yang berhubungan dengan menjalankan pekerjaan,
 *   datanya milik folder yang dipilih di bilah folder.
 * - Konteks Tenant: pengelolaan seluruh penyewa — folder itu sendiri,
 *   pengguna, robot dan mesin, umpan paket, peringatan, audit, setelan.
 *
 * Setiap tab menyebut izin yang membukanya (lihat lib/permissions.ts); tab tanpa
 * izin terbuka untuk siapa pun yang masuk. Tab dengan sub-tab cukup terbuka
 * oleh SALAH SATU izin sub-tabnya, dan membuka sub-tab pertama yang boleh.
 *
 * Label ditulis dalam bahasa Indonesia dan diterjemahkan saat dirender, sama
 * seperti seluruh antarmuka.
 */

export type SubTab = {
  label: string;
  href: string;
  /** Izin yang membuka sub-tab ini. */
  permission?: string;
};

export type Tab = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Awalan jalur yang membuat tab ini tampak aktif. */
  prefix: string;
  /** Izin yang membukanya — cukup salah satu. */
  permission?: string[];
  /** Sub-tabnya; tautan tab menuju sub-tab pertama yang boleh dibuka. */
  sub?: SubTab[];
};

export type NavigationContext = "tenant" | "folder";

/** Tab di dalam halaman, di bawah tab utama. */
export const SUB_TABS: Record<string, SubTab[]> = {
  automation: [
    { label: "Proses", href: "/automation/processes", permission: "processes.read" },
    { label: "Pekerjaan", href: "/automation/jobs", permission: "jobs.read" },
    { label: "Pemicu", href: "/automation/triggers", permission: "triggers.read" },
    { label: "Paket", href: "/automation/packages", permission: "packages.read" },
    { label: "Catatan", href: "/automation/logs", permission: "logs.read" },
  ],
  monitoring: [
    { label: "Ikhtisar", href: "/monitoring/overview", permission: "jobs.read" },
    { label: "Mesin", href: "/monitoring/machines", permission: "robots.read" },
    { label: "Proses", href: "/monitoring/processes", permission: "jobs.read" },
    { label: "Antrean", href: "/monitoring/queues", permission: "queues.read" },
    { label: "SLA", href: "/monitoring/sla", permission: "queues.read" },
    { label: "Robot", href: "/monitoring/robots", permission: "robots.read" },
  ],
  tenantUsers: [
    { label: "Pengguna", href: "/tenant/users", permission: "users.read" },
    { label: "Peran", href: "/tenant/users/roles", permission: "roles.read" },
  ],
  tenantRobots: [
    { label: "Robot", href: "/tenant/robots", permission: "robots.read" },
    { label: "Mesin", href: "/tenant/robots/machines", permission: "machines.read" },
    { label: "Lingkungan", href: "/tenant/robots/environments", permission: "environments.read" },
    { label: "Pembaruan Agent", href: "/tenant/robots/updates", permission: "machines.read" },
  ],
  // Seperti Settings di Orchestrator, dengan Non-Working Days sebagai tabnya (V16).
  tenantSettings: [
    { label: "Umum", href: "/tenant/settings", permission: "settings.read" },
    { label: "Hari Non-Kerja", href: "/tenant/settings/calendars", permission: "calendars.read" },
    // Batas waktu sesi menganggur dasbor (V18).
    { label: "Sesi & Keamanan", href: "/tenant/settings/session", permission: "settings.read" },
  ],
};

/** Izin yang membuka salah satu sub-tab. */
const subPermissions = (sub: SubTab[]) => sub.flatMap((s) => (s.permission ? [s.permission] : []));

export const FOLDER_TABS: Tab[] = [
  { label: "Beranda", href: "/", icon: House, prefix: "/" },
  {
    label: "Automations",
    href: "/automation/processes",
    icon: Cog,
    prefix: "/automation",
    permission: subPermissions(SUB_TABS.automation),
    sub: SUB_TABS.automation,
  },
  {
    label: "Pemantauan",
    href: "/monitoring/overview",
    icon: ChartNoAxesColumn,
    prefix: "/monitoring",
    permission: subPermissions(SUB_TABS.monitoring),
    sub: SUB_TABS.monitoring,
  },
  { label: "Queues", href: "/queues", icon: CopyPlus, prefix: "/queues", permission: ["queues.read"] },
  { label: "Assets", href: "/assets", icon: AppWindow, prefix: "/assets", permission: ["assets.read"] },
  // NONAKTIF-SEMENTARA (ember): buka komentar untuk menampilkan lagi.
  // { label: "Ember Penyimpanan", href: "/buckets", ikon: List, awalan: "/buckets", izin: ["buckets.read"] },
  { label: "Setelan", href: "/folder-settings", icon: Settings, prefix: "/folder-settings" },
];

export const TENANT_TABS: Tab[] = [
  { label: "Folder|tab", href: "/tenant/folders", icon: Folders, prefix: "/tenant/folders", permission: ["folders.read"] },
  {
    label: "Pengguna",
    href: "/tenant/users",
    icon: Users,
    prefix: "/tenant/users",
    permission: subPermissions(SUB_TABS.tenantUsers),
    sub: SUB_TABS.tenantUsers,
  },
  {
    label: "Robot",
    href: "/tenant/robots",
    icon: Bot,
    prefix: "/tenant/robots",
    permission: subPermissions(SUB_TABS.tenantRobots),
    sub: SUB_TABS.tenantRobots,
  },
  { label: "Paket", href: "/tenant/packages", icon: Package, prefix: "/tenant/packages", permission: ["packages.read"] },
  // V20: feed library — izin paket, seperti di UiPath (Packages › Libraries).
  { label: "Library", href: "/tenant/libraries", icon: Library, prefix: "/tenant/libraries", permission: ["packages.read"] },
  // V27: aplikasi eksternal yang memicu robot lewat API (OAuth 2.0 Client Credentials).
  {
    label: "Aplikasi Eksternal",
    href: "/tenant/external-apps",
    icon: PlugZap,
    prefix: "/tenant/external-apps",
    permission: ["externalApps.read"],
  },
  { label: "Peringatan", href: "/tenant/alerts", icon: Bell, prefix: "/tenant/alerts", permission: ["alerts.read"] },
  { label: "Audit", href: "/tenant/audit", icon: History, prefix: "/tenant/audit", permission: ["audit.read"] },
  {
    label: "Setelan",
    href: "/tenant/settings",
    icon: Settings,
    prefix: "/tenant/settings",
    permission: subPermissions(SUB_TABS.tenantSettings),
    sub: SUB_TABS.tenantSettings,
  },
];

/**
 * Tab yang boleh dibuka, dengan tautan ke sub-tab pertama yang boleh — orang
 * tanpa izin membaca proses yang mengklik Automations langsung sampai di
 * Pekerjaan, bukan di halaman yang menolaknya.
 */
export function getVisibleTabs(tabs: Tab[], can: (permission: string) => boolean): Tab[] {
  return tabs
    .filter((tab) => !tab.permission || tab.permission.some(can))
    .map((tab) => {
      const isFirst = tab.sub?.find((s) => !s.permission || can(s.permission));
      return isFirst ? { ...tab, href: isFirst.href } : tab;
    });
}

/**
 * Izin yang membuka sebuah halaman — cukup salah satu — atau null kalau
 * halaman itu terbuka untuk siapa pun yang masuk. Diambil dari susunan menu
 * di atas, jadi menu dan penjaga halaman tidak bisa berbeda pendapat.
 */
export function getPermissionsForPath(pathname: string): string[] | null {
  for (const list of Object.values(SUB_TABS)) {
    const sub = list.find((s) => s.href === pathname);
    if (sub) return sub.permission ? [sub.permission] : null;
  }

  const tab = [...FOLDER_TABS, ...TENANT_TABS].find((x) => isTabActive(x, pathname));

  return tab?.permission ?? null;
}

/**
 * Halaman terakhir yang dibuka di tiap konteks, selama tab ini terbuka.
 *
 * Berpindah konteks lewat bilah folder kembali ke halaman TERAKHIR di konteks
 * itu, bukan ke halaman pertamanya: orang yang menengok daftar pengguna lalu
 * mengklik sebuah folder mengharapkan antrean yang tadi ditinggalkannya.
 */
const lastPaths: Record<NavigationContext, string> = { tenant: "/tenant", folder: "/" };

export function rememberPath(pathname: string) {
  lastPaths[getContextFor(pathname)] = pathname;
}

export function getLastPath(context: NavigationContext): string {
  return lastPaths[context];
}

export function getContextFor(pathname: string): NavigationContext {
  return pathname === "/tenant" || pathname.startsWith("/tenant/") ? "tenant" : "folder";
}

/**
 * Tab utama yang aktif untuk sebuah jalur.
 *
 * Beranda cocok PERSIS, bukan lewat awalan: "/" adalah awalan dari setiap
 * jalur, dan Beranda akan selalu tampak aktif.
 */
export function isTabActive(tab: Tab, pathname: string): boolean {
  if (tab.prefix === "/") return pathname === "/";

  return pathname === tab.prefix || pathname.startsWith(tab.prefix + "/");
}

/** Ke mana tiap jenis hasil pencarian mengarah. */
export const SEARCH_PAGES: Record<string, string> = {
  processes: "/automation/processes",
  triggers: "/automation/triggers",
  queues: "/queues",
  assets: "/assets",
  buckets: "/buckets",
  folders: "/",
  packages: "/tenant/packages",
  robots: "/tenant/robots",
};
