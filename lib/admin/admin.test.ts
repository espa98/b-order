import { describe, expect, it } from "vitest";
import { describePlatformAudit } from "./audit";
import { noticeSchema, planLimitSchema, settingsSchema, storeActionSchema } from "./schemas";

describe("슈퍼유저 콘솔 입력", () => {
  it("모든 서점 조치는 사유가 필요하다", () => {
    for (const kind of ["suspend", "unsuspend"] as const) {
      expect(storeActionSchema.safeParse({ kind, reason: "  " }).success).toBe(false);
      expect(storeActionSchema.safeParse({ kind, reason: "확인" }).success).toBe(true);
    }
    expect(storeActionSchema.safeParse({ kind: "trial", reason: "r", days: "91" }).success).toBe(false);
  });

  it("공지 시각은 서울 시각으로 읽는다", () => {
    const parsed = noticeSchema.parse({ title: "t", body: "b", startsAt: "2026-12-05T09:00", endsAt: "" });
    expect(parsed.startsAt).toBe("2026-12-05T09:00:00+09:00");
    expect(parsed.endsAt).toBeUndefined();
    expect(noticeSchema.safeParse({ title: "t", body: "b", startsAt: "2026-12-05T09:00", endsAt: "2026-12-05T08:00" }).success).toBe(false);
  });

  it("예약어를 나누고, 도서 수 빈 칸은 무제한이다", () => {
    expect(settingsSchema.parse({ yes24DataToAi: false, reservedSlugs: "admin, New\nnew", defaultPlan: "basic" }).reservedSlugs).toEqual(["admin", "new"]);
    expect(planLimitSchema.parse({ plan: "pro", maxMembers: "10", maxBooks: " ", maxAi: "0" }).maxBooks).toBeNull();
    expect(planLimitSchema.safeParse({ plan: "pro", maxMembers: "0", maxBooks: "", maxAi: "0" }).success).toBe(false);
  });
});

describe("플랫폼 감사 설명", () => {
  it("바뀐 값과 사유를 보여 준다", () => {
    expect(describePlatformAudit({ action: "platform.plan_change", detail: { reason: "파일럿 참여", plan: { old: "basic", new: "pilot" } } }))
      .toEqual({ label: "요금제 변경", change: "basic → pilot · 사유: 파일럿 참여" });
    expect(describePlatformAudit({
      action: "platform.plan_limits",
      detail: { plan: "basic", old: { max_members: 3, max_books: 3000 }, new: { max_members: 3, max_books: null } },
    }).change).toBe("basic: 도서 수: 3000 → 무제한");
  });
});
