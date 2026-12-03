import { useQuery } from "@tanstack/react-query";
import { matchesPermission } from "@/lib/permissions";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

export function usePermissions() {
  const me = useQuery({ queryKey: ["me"], queryFn: OpenOrchestratorApi.me, staleTime: 30_000 });
  const patterns = me.data?.permissions;

  return {
    /** Izinnya sudah diketahui. */
    isReady: me.isSuccess,
    /**
     * Selama izinnya belum diketahui — dan dari server lama yang belum
     * mengirimnya — semuanya dianggap boleh: menyembunyikan lalu memunculkan
     * menu terasa lebih rusak daripada sebaliknya, dan server tetap menolak
     * yang memang tidak boleh.
     */
    can: (permission: string) => !patterns || matchesPermission(patterns, permission),
    /** Boleh salah satu. */
    canAny: (permissions: readonly string[]) => !patterns || permissions.some((i) => matchesPermission(patterns, i)),
  };
}
