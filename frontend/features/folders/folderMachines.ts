import type { QueryClient } from "@tanstack/react-query";

// ---------------------------------------------------------------------
// Mesin
// ---------------------------------------------------------------------

/** Pendaftaran mesin mengubah apa yang bisa dipilih di Start Job dan angka di Beranda. */
export function refreshFolderMachines(client: QueryClient, folderId: string) {
  client.invalidateQueries({ queryKey: ["folderMachines", folderId] });
  client.invalidateQueries({ queryKey: ["folderAvailableMachines", folderId] });
  client.invalidateQueries({ queryKey: ["folderMembers", folderId] });
  client.invalidateQueries({ queryKey: ["start-options"] });
  client.invalidateQueries({ queryKey: ["process-machines"] });
  client.invalidateQueries({ queryKey: ["machines"] });
  client.invalidateQueries({ queryKey: ["dashboard"] });
}

/** "Production 2 · Testing 1"; kosong kalau mesinnya tanpa runtime. */
export function describeRuntimes(runtimes: Record<string, number>, t: (text: string) => string): string {
  return Object.entries(runtimes)
    .filter(([, n]) => n > 0)
    .map(([type, n]) => `${t(type)} ${n}`)
    .join(" · ");
}

export function getTotalRuntimes(runtimes: Record<string, number>): number {
  return Object.values(runtimes).reduce((a, b) => a + b, 0);
}
