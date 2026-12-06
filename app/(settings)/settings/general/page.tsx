import { redirect } from "next/navigation";
import { requireOwnerOf } from "@/lib/auth";

// General is gone: a company's name, logo and time zone are in its Edit in Settings → Companies. Old links land there.
export default async function GeneralPage() {
  await requireOwnerOf();
  redirect("/settings/companies");
}
