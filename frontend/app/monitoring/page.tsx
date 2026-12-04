import { redirect } from "next/navigation";

/** Tab Pemantauan dibuka di halaman pertamanya, Ikhtisar. */
export default function MonitoringIndexPage() {
  redirect("/monitoring/overview");
}
