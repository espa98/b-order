import "server-only";

// 대표의 세션으로 읽는다(RLS). 숫자를 세는 기준은 한도를 막는 DB 함수와 같다.
import { cache } from "react";
import { seoulToday } from "@/components/inventory/ui";
import { unwrap } from "@/lib/stock/queries";
import { createClient } from "@/lib/supabase/server";
import type { Usage } from "./limits";

export const storeUsage = cache(async (storeId: string) => {
  const supabase = await createClient();
  const count = async (query: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const { count, error } = await query;
    if (error) throw new Error(`사용량 조회 실패: ${error.message}`);
    return count ?? 0;
  };
  const head = { count: "exact", head: true } as const;
  const [store, members, pendingInvites, books, counter] = await Promise.all([
    supabase.from("stores").select("status, trial_ends_at, plan_id, plans(name, monthly_price, max_members, max_books, max_ai_per_month)")
      .eq("id", storeId).single().then(unwrap),
    count(supabase.from("memberships").select("id", head).eq("store_id", storeId).eq("status", "active")),
    count(supabase.from("invitations").select("id", head).eq("store_id", storeId)
      .is("accepted_at", null).is("canceled_at", null).gt("expires_at", new Date().toISOString())),
    count(supabase.from("books").select("id", head).eq("store_id", storeId).eq("is_active", true)),
    supabase.from("usage_counters").select("ai_public_count, ai_member_count, yes24_count")
      .eq("store_id", storeId).eq("month", seoulToday().slice(0, 7)).maybeSingle(),
  ]);
  if (counter.error) throw new Error(`사용량 조회 실패: ${counter.error.message}`);
  const plan = store.plans!;
  const usage: Usage = {
    members, pendingInvites, maxMembers: plan.max_members,
    books, maxBooks: plan.max_books,
    aiPublic: counter.data?.ai_public_count ?? 0, aiMember: counter.data?.ai_member_count ?? 0, maxAi: plan.max_ai_per_month,
    yes24: counter.data?.yes24_count ?? 0,
  };
  return { usage, status: store.status, trialEndsAt: store.trial_ends_at, planId: store.plan_id, planName: plan.name, price: plan.monthly_price };
});
