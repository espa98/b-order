"use server";

import { redirect } from "next/navigation";
import { safeNext } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/server";

export async function logout(formData: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(safeNext(formData.get("next")) ?? "/login");
}
