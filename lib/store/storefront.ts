import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getMyMembership, getStoreContext } from "./context";
import { logoPublicUrl } from "./logo";

/** 랜딩 계열(L-01~L-05) 공통 진입. 없는 슬러그는 404. member가 null이면 방문자 화면이다. */
export const loadStorefront = cache(async (rawSlug: string) => {
  const slug = rawSlug.toLowerCase();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("public_store_profile", { p_slug: slug });
  if (error) throw new Error(`서점 조회 실패: ${error.message}`);
  const row = data?.[0];
  if (!row) notFound();
  const store = { ...row, logo_url: logoPublicUrl(row.logo_url) };

  const membership = await getMyMembership();
  const mine = membership?.slug === slug ? membership : null;
  const member = store.is_open ? await getStoreContext(slug) : null;
  return { slug, base: `/s/${slug}`, store, mine, member };
});

export type Storefront = Awaited<ReturnType<typeof loadStorefront>>;
