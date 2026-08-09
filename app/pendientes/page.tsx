import { redirect } from "next/navigation";
import { activeLot } from "@/lib/data";

export default async function PendingShortcut() {
  const lot = await activeLot();
  redirect(`/lotes/${lot.id}/pendientes`);
}
