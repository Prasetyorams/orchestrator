/**
 * Ikon OpenOrchestrator — monogram O, sama dengan app/icon.svg (favicon), yang
 * juga menjadi dasar favicon.ico dan apple-icon.png (tools/generate-icons.mjs).
 *
 * Warnanya tetap, tidak ikut tema terang/gelap: ikon adalah tanda pengenal,
 * dan tanda pengenal yang berganti warna terlihat seperti aplikasi lain.
 */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="8 8 104 104"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect x="8" y="8" width="104" height="104" rx="26" fill="#0F172A" />
      <circle cx="60" cy="60" r="28" stroke="#FFFFFF" strokeWidth="9" />
      <circle cx="60" cy="32" r="9" fill="#EA4317" />
      <circle cx="84.25" cy="74" r="9" fill="#EA4317" />
      <circle cx="35.75" cy="74" r="9" fill="#EA4317" />
    </svg>
  );
}
