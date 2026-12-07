import { describe, expect, it } from "vitest";
import { orderActions } from "./labels";
import { pickupMessage, readyDayCount } from "./message";
import { classifyQuick } from "./quick-search";

describe("상태 버튼 (F-ORD-03)", () => {
  const staff = { owner: false, writable: true };
  it("직원에게는 반품이 없다", () => {
    expect(orderActions("completed", staff)).toEqual([]);
    expect(orderActions("completed", { owner: true, writable: true })).toEqual(["return"]);
  });
  it("읽기 전용 서점은 수령가능 주문의 완료만", () => {
    expect(orderActions("ready", { owner: true, writable: false })).toEqual(["complete", "message"]);
    expect(orderActions("confirmed", { owner: true, writable: false })).toEqual([]);
  });
});

it("수령 안내 문구의 치환자를 채운다", () => {
  const text = pickupMessage("{고객명}/{도서명}/{권수}/{금액}/{보관마감일}/{서점명}/{모름}", {
    customerName: "홍길동", titles: ["책A", "책B"], quantity: 3, amount: 45000, storeName: "서점 A",
    businessHours: null, readyAt: "2026-12-04T03:00:00Z", holdDays: 14,
  });
  expect(text).toBe("홍길동/책A 외 2권/3/45,000원/12월 18일/서점 A/{모름}");
});

it("빠른 검색어 판별", () => {
  expect(classifyQuick("ob-261204-001").kind).toBe("orderNo");
  expect(classifyQuick("OB-B000123").kind).toBe("bookCode");
  expect(classifyQuick("979-11-000000-11").kind).toBe("isbn");
  expect(classifyQuick("1234").kind).toBe("phone4");
  expect(classifyQuick("홍길동").kind).toBe("text");
});

describe("보관 초과 n일째 (B-01)", () => {
  it("수령가능이 된 날을 1일째로 센다", () => {
    expect(readyDayCount("2026-12-03T05:00:00Z", "2026-12-03")).toBe(1);
    expect(readyDayCount("2026-11-18T05:00:00Z", "2026-12-03")).toBe(16);
  });
  it("서울 날짜 기준: UTC로는 전날 밤이어도 서울은 다음 날", () => {
    // 2026-12-02 16:00 UTC = 2026-12-03 01:00 KST
    expect(readyDayCount("2026-12-02T16:00:00Z", "2026-12-03")).toBe(1);
  });
});
