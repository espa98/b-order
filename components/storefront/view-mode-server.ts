import "server-only";
import { cookies } from "next/headers";
import { parseView, VIEW_COOKIE, type View } from "./view-mode";

/** 주소의 view, 없으면 저장해 둔 쿠키, 없으면 목록 */
export async function currentView(param: unknown): Promise<View> {
  return parseView(param) ?? parseView((await cookies()).get(VIEW_COOKIE)?.value) ?? "list";
}
