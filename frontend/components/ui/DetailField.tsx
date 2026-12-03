import { cn } from "@/lib/utils";

/** A read-only label/value pair inside a description list. */
export function DetailField({
  label,
  value,
  fallback = "",
  className,
}: {
  label: string;
  value: string | number | null | undefined;
  /** Shown when there is no value. */
  fallback?: string;
  className?: string;
}) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cn("font-medium text-ink", className)}>{value === null || value === undefined || value === "" ? fallback : value}</dd>
    </div>
  );
}
