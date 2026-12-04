import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";

export type ContentChannel = Database["public"]["Enums"]["content_channel"];

export const CHANNELS: Record<ContentChannel, { label: string; drafts: number }> = {
  instagram: { label: "인스타그램", drafts: 1 },
  facebook_blog: { label: "페이스북·블로그", drafts: 1 },
  pop: { label: "매장 POP", drafts: 3 },
};
export const TONES = ["다정한", "담백한", "유쾌한", "정중한"] as const;
export const CHECK_NOTICE = "가격·재고·인용·수상 정보는 게시 전에 꼭 확인해 주세요.";

const channel = z.enum(["instagram", "facebook_blog", "pop"]);
const settings = {
  channel,
  audience: z.string().trim().max(100, "대상 독자는 100자까지예요."),
  tone: z.enum(TONES),
  memo: z.string().trim().max(500, "메모는 500자까지예요."),
};

export const draftRequestSchema = z.object({ slug: z.string().min(1), bookId: z.uuid(), ...settings });

export const saveContentSchema = z.object({
  bookId: z.uuid(),
  ...settings,
  body: z.string().trim().min(1, "내용을 써 주세요.").max(5000, "5000자까지예요."),
  aiGenerated: z.boolean(),
});
