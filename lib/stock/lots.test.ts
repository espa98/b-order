import { describe, expect, it } from "vitest";
import { defaultAllocation, formatRate, needsLotChoice, parseRate, rateOf, unitCostOf } from "./lots";

describe("매입율 계산", () => {
  it("단가 = 정가 × 매입율, 원 단위 반올림", () => {
    expect(unitCostOf(15000, 65)).toBe(9750);
    expect(unitCostOf(16800, 65.5)).toBe(11004);
    expect(unitCostOf(null, 65)).toBeNull();
    expect(unitCostOf(15000, null)).toBeNull();
  });

  it("단가를 고치면 매입율을 소수 첫째 자리로", () => {
    expect(rateOf(15000, 10400)).toBe(69.3);
    expect(rateOf(0, 100)).toBeNull();
    expect(rateOf(null, 100)).toBeNull();
  });

  it("매입율 입력은 0~100, 소수 한 자리까지", () => {
    expect(parseRate("")).toBeNull();
    expect(parseRate("65")).toBe(65);
    expect(parseRate("65.5")).toBe(65.5);
    expect(parseRate("65.55")).toBeUndefined();
    expect(parseRate("101")).toBeUndefined();
    expect(parseRate("abc")).toBeUndefined();
  });

  it("표시", () => {
    expect(formatRate(65)).toBe("65%");
    expect(formatRate(null)).toBe("매입율 미정");
  });
});

describe("판매 로트 배분", () => {
  const lots = [
    { id: "a", rate: 65, qty: 2 },
    { id: "b", rate: 70, qty: 3 },
    { id: "c", rate: null, qty: 0 },
  ];

  it("수량이 0이 아닌 로트가 2개 이상이면 골라야 한다", () => {
    expect(needsLotChoice(lots)).toBe(true);
    expect(needsLotChoice([lots[0], lots[2]])).toBe(false);
  });

  it("보유가 있는 로트부터 채운다", () => {
    expect(defaultAllocation(lots, 4)).toEqual({ a: 2, b: 2, c: 0 });
  });

  it("모자라면 첫 로트에 더한다(음수 허용)", () => {
    expect(defaultAllocation(lots, 7)).toEqual({ a: 4, b: 3, c: 0 });
  });
});
