import { describe, expect, it } from "vitest";
import { describeAudit, type AuditNames } from "./audit/format";
import { errorMessage } from "./errors";
import { toCsv } from "./sales/csv";
import { periodRange } from "./sales/period";
import { storeSettingsSchema } from "./store/schemas";

describe("판매 통계 기간", () => {
  const today = "2026-12-05"; // 토요일
  it("기본은 이번 달", () => expect(periodRange({}, today)).toEqual({ period: "month", from: "2026-12-01", to: today, unit: "day" }));
  it("이번 주는 월요일부터", () => expect(periodRange({ period: "week" }, today).from).toBe("2026-11-30"));
  it("일요일도 지난 월요일부터", () => expect(periodRange({ period: "week" }, "2026-12-06").from).toBe("2026-11-30"));
  it("지난달", () => expect(periodRange({ period: "last_month" }, "2026-01-15")).toMatchObject({ from: "2025-12-01", to: "2025-12-31" }));
  it("직접 선택은 뒤바뀐 날짜를 바로잡고 길면 월 단위", () =>
    expect(periodRange({ period: "custom", from: "2026-12-05", to: "2026-01-01" }, today))
      .toMatchObject({ from: "2026-01-01", to: "2026-12-05", unit: "month" }));
  it("없는 날짜는 무시한다", () =>
    expect(periodRange({ period: "custom", from: "2026-02-30", to: "x" }, today)).toMatchObject({ from: "2026-12-01", to: today }));
});

describe("CSV", () => {
  it("BOM, CRLF, 따옴표 처리", () =>
    expect(toCsv(["제목", "금액"], [['쉼표, "따옴표"', -1000], ["책", null]]))
      .toBe('﻿제목,금액\r\n"쉼표, ""따옴표""",-1000\r\n책,\r\n'));
  it("수식처럼 시작하는 글자는 실행되지 않게", () => expect(toCsv(["a"], [["=1+1"]])).toContain("'=1+1"));
});

describe("감사 이력 문구", () => {
  const names: AuditNames = {
    books: new Map([["b", "OB-B000001 오후의 서점"]]), sales: new Map(), customers: new Map(), suppliers: new Map(),
    invitations: new Map(), users: new Map([["u1", "대표A"], ["u2", "직원A"]]),
  };
  it("재고 조정", () =>
    expect(describeAudit({ action: "stock.adjust", target_id: "b", detail: { reason: "stock_count", on_hand: { old: 3, new: 1 }, memo: null } }, names))
      .toEqual({ label: "재고 조정", target: "OB-B000001 오후의 서점", change: "실사 차이 · 보유 3 → 1" }));
  it("설정 변경은 이전 → 새 값", () =>
    expect(describeAudit({ action: "store.update", target_id: null, detail: { pickup_hold_days: { old: 14, new: 7 } } }, names).change)
      .toBe("보관 일수: 14 → 7"));
  it("대표 양도", () =>
    expect(describeAudit({ action: "ownership.accept", target_id: null, detail: { from_user_id: "u1", to_user_id: "u2" } }, names).change)
      .toBe("대표 대표A → 직원A"));
});

describe("서점 설정 입력", () => {
  const valid = { businessNo: "", businessName: "", representativeName: "", businessType: "", businessItem: "", name: "서점", address: "", phone: "", fax: "", businessHours: "", orderPrefix: "OB", holdDays: "14", template: "{고객명}", genres: "소설, 시" };
  it("정상", () => expect(storeSettingsSchema.safeParse(valid).success).toBe(true));
  it.each([["orderPrefix", "A"], ["orderPrefix", "ob"], ["holdDays", "0"], ["holdDays", "61"], ["name", " "]])("%s=%s 거절", (key, value) =>
    expect(storeSettingsSchema.safeParse({ ...valid, [key]: value }).success).toBe(false));
  it("서점 이름을 비우면 상호를 쓴다", () => {
    const parsed = storeSettingsSchema.parse({ ...valid, name: "", businessNo: "123-45-67891", businessName: " 오후책방 ", representativeName: "김대표" });
    expect(parsed.name).toBe("오후책방");
  });
  it("사업자 정보는 하나라도 넣으면 번호·상호·대표자명이 모두 필요하다", () => {
    const result = storeSettingsSchema.safeParse({ ...valid, businessType: "소매업", businessNo: "123-45-67890" });
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(["businessNo", "businessName", "representativeName"]);
  });
  it("계정 수 한도 문구", () => expect(errorMessage({ message: "MEMBER_LIMIT", details: "3" })).toContain("계정 수 한도(3)"));
});
