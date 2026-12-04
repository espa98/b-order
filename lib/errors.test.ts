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
      details: JSON.stringify([{ book_id: "1", book_code: "OB-B000001", title: "t", on_hand: 0, after: -1 }]),
    };
    expect(presaleShortages(error)).toHaveLength(1);
    expect(errorMessage(error)).toContain("OB-B000001 -1권");
  });

  it("모르는 오류는 일반 문구", () => {
    expect(errorMessage({ message: "connection reset" })).toBe(E_SAVE);
  });
});
