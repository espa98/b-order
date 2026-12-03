import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { isStoreOpenToMembers, isStoreWritable } from "./paths";

export type StoreContext = {
  store: { id: string; slug: string; name: string };
  role: Database["public"]["Enums"]["member_role"];
  status: Database["public"]["Enums"]["store_status"];
  writable: boolean;
  userName: string;
};

/** 로그인 사용자의 활성 소속(정지·해지 서점 포함). 없으면 null. */
export const getMyMembership = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.rpc("my_membership");
  if (error) throw new Error(`소속 확인 실패: ${error.message}`);
  return data?.[0] ?? null;
});

/** 이 서점의 멤버로 들어갈 수 있을 때만 값을 준다. */
export const getStoreContext = cache(async (slug: string): Promise<StoreContext | null> => {
  const m = await getMyMembership();
  if (!m || m.slug !== slug.toLowerCase() || !isStoreOpenToMembers(m.status)) return null;
  return {
    store: { id: m.store_id, slug: m.slug, name: m.name },
    role: m.role,
    status: m.status,
    writable: isStoreWritable(m.status),
    userName: m.display_name,
  };
});

/** 백오피스 페이지·레이아웃 공통 진입 검사. 멤버가 아니면 랜딩으로. */
export async function requireStoreContext(slug: string) {
  return (await getStoreContext(slug)) ?? redirect(`/s/${encodeURIComponent(slug.toLowerCase())}`);
}
