import { redirect } from "next/navigation";

/** Tab Pemantauan dibuka di halaman pertamanya, Robot. */
export default function MonitoringIndexPage() {
  redirect("/monitoring/robots");
}
