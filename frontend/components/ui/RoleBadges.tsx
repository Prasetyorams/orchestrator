import { Badge } from "@/components/ui/primitives";

/**
 * Semua peran seseorang (V35). Server lama hanya mengirim `role` — satu peran
 * itu yang dipakai.
 */
export function rolesOf(user: { role: string; roles?: string[] | null }): string[] {
  return user.roles && user.roles.length ? user.roles : user.role ? [user.role] : [];
}

/** Satu lencana per peran, peran utama lebih dulu. */
export function RoleBadges({ user }: { user: { role: string; roles?: string[] | null } }) {
  return (
    <span className="flex flex-wrap gap-1">
      {rolesOf(user).map((name) => (
        <Badge key={name} value={name.toUpperCase()} label={name} />
      ))}
    </span>
  );
}
