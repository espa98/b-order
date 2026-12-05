import "server-only";

// A-09 지원 접근 열람(F-ADM-07). 화면마다 조회 전에 openSupport를 부른다: 허용을 확인하고 기록한다.
// 조회는 슈퍼유저 세션 + RLS(can_support_read)이고, 쿼리는 반드시 store_id로 좁힌다.
import { notFound } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "./guard";

/** 허용 중이 아니면 false. 이때는 서점 데이터를 읽지 않는다. */
export async function openSupport(storeId: string, screen: string) {
  await requireAdmin();
  if (!z.uuid().safeParse(storeId).success) notFound();
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_support_view", { p_store: storeId, p_screen: screen });
  if (!error) return true;
  if (error.message === "SUPPORT_NOT_ALLOWED") return false;
  throw new Error(`열람 기록 실패: ${error.message}`);
}

export const PAGE_SIZE = 50;
export const pageNumber = (value: string | undefined) => Math.max(Math.trunc(Number(value)) || 1, 1);
export const pageRange = (page: number) => [(page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1] as const;
