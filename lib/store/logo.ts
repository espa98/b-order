import { publicSupabaseEnv } from "@/lib/supabase/env";

export const LOGO_BUCKET = "store-logos";
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_TYPES: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
};

/** stores.logo_url은 Storage 경로다. 화면에는 공개 주소로 바꿔 보낸다. */
export function logoPublicUrl(path: string | null) {
  return path ? `${publicSupabaseEnv().url}/storage/v1/object/public/${LOGO_BUCKET}/${path}` : null;
}
