import { describe, expect, it } from "vitest";
import { maskPhone, stockState, formatWon } from "@/lib/format";
import { isStoreWritable, parseStorePath } from "@/lib/store/paths";
import { addFailure, parseFailures, remainingLockSeconds, serializeFailures } from "./lockout";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("같은 사이트 경로만 허용한다", () => {
    expect(safeNext("/s/store-a")).toBe("/s/store-a");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "s/a", "", null]) {
      expect(safeNext(bad)).toBeNull();
    }
  });
});

describe("로그인 실패 대기", () => {
  it("5번째 실패부터 5분 잠그고, 끝나면 다시 센다", () => {
    let f = parseFailures(undefined);
    for (let i = 0; i < 4; i++) f = addFailure(f, 1000);
    expect(remainingLockSeconds(f, 1000)).toBe(0);
    f = addFailure(f, 1000);
    expect(remainingLockSeconds(f, 1000)).toBe(300);
    expect(parseFailures(serializeFailures(f))).toEqual(f);
    expect(addFailure(f, 1000 + 300_000)).toEqual({ count: 1, lockedUntil: 0 });
  });
});

describe("표시 규칙", () => {
  it("금액과 연락처", () => {
    expect(formatWon(1234567)).toBe("1,234,567원");
    expect(maskPhone("010-9876-1234")).toBe("010-****-1234");
    expect(maskPhone("123")).toBe("****");
  });
  it("재고 배지", () => {
    expect(stockState(-2, -2, 0)).toEqual({ tone: "none", label: "미입고 판매 2권" });
    expect(stockState(1, 0, 0)).toEqual({ tone: "none", label: "없음" });
    expect(stockState(2, 2, 2)).toEqual({ tone: "low", label: "부족 2" });
    expect(stockState(3, 3, 2)).toEqual({ tone: "ok", label: "가용 3" });
  });
});

describe("서점 경로", () => {
  it("백오피스와 공개 경로를 구분한다", () => {
    expect(parseStorePath("/s/store-a/orders/1")).toEqual({ slug: "store-a", isBackoffice: true });
    expect(parseStorePath("/s/store-a/search")?.isBackoffice).toBe(false);
    expect(parseStorePath("/s/store-a")?.isBackoffice).toBe(false);
    expect(parseStorePath("/login")).toBeNull();
  });
  it("읽기 전용 서점은 쓰기 불가", () => {
    expect(isStoreWritable("past_due")).toBe(true);
    expect(isStoreWritable("read_only")).toBe(false);
  });
});
