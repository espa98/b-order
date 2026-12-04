// DB 마이그레이션이 던지는 모든 코드에 화면 문구가 있는지 확인한다
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { E_SAVE, errorMessage, presaleShortages } from "./errors";

const dir = new URL("../supabase/migrations/", import.meta.url);
const sql = readdirSync(dir)
  .filter((f) => /_(stock|order|update_book)/.test(f))
  .map((f) => readFileSync(new URL(f, dir), "utf8"))
  .join("\n");
const codes = [...new Set([...sql.matchAll(/raise exception '([A-Z_]+)'/g)].map((m) => m[1]))];

describe("오류 코드 문구", () => {
  it("재고·주문 함수의 모든 코드에 문구가 있다", () => {
    expect(codes).toEqual(expect.arrayContaining(["INVALID_TRANSITION", "NEEDS_PRESALE_CONFIRM", "FORBIDDEN", "STORE_READ_ONLY"]));
    expect(codes.filter((code) => errorMessage({ message: code }) === E_SAVE)).toEqual([]);
  });

  it("입고 전 판매는 도서별 결과 재고를 알려 준다", () => {
    const error = {
      message: "NEEDS_PRESALE_CONFIRM",
      details: JSON.stringify([{ book_id: "1", book_code: "OB-B000001", title: "t", on_hand: 0, after: -1, reserved_others: 0 }]),
    };
    expect(presaleShortages(error)).toHaveLength(1);
    expect(errorMessage(error)).toContain("OB-B000001 -1권");
    expect(errorMessage(error)).not.toContain("예약");
  });

  it("다른 주문의 예약 때문이면 음수라고 말하지 않는다", () => {
    const error = {
      message: "NEEDS_PRESALE_CONFIRM",
      details: JSON.stringify([{ book_id: "1", book_code: "OB-B000001", title: "t", on_hand: 1, after: 0, reserved_others: 1 }]),
    };
    expect(errorMessage(error)).toBe("재고가 부족한 책이 있어요. 다른 주문에 예약된 책: OB-B000001 1권. 그래도 판매할까요?");
  });

  it("모르는 오류는 일반 문구", () => {
    expect(errorMessage({ message: "connection reset" })).toBe(E_SAVE);
  });
});
