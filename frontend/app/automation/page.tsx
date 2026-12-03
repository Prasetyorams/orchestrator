import { redirect } from "next/navigation";

/** Tab Automations dibuka di halaman pertamanya, Proses. */
export default function AutomationIndexPage() {
  redirect("/automation/processes");
}
