import { describe, expect, it } from "vitest";
import { nearLimits, percent, type Usage } from "./limits";

const base: Usage = { members: 1, pendingInvites: 0, maxMembers: 3, books: 0, maxBooks: 10, aiPublic: 0, aiMember: 0, maxAi: 10, yes24: 0 };

describe("요금제 한도", () => {
  it("80%부터 알린다", () => {
    expect(nearLimits({ ...base, books: 7, aiMember: 7 })).toEqual([]);
    expect(nearLimits({ ...base, books: 8, aiPublic: 5, aiMember: 3 }).map((x) => x.label)).toEqual(["등록 도서", "이번 달 AI 사용"]);
    expect(nearLimits({ ...base, members: 2, pendingInvites: 1 })).toEqual([{ label: "계정 수", used: 3, max: 3 }]);
  });

  it("무제한은 알리지 않는다", () => {
    expect(nearLimits({ ...base, books: 100000, maxBooks: null })).toEqual([]);
    expect(percent(100, null)).toBe(0);
    expect(percent(15, 10)).toBe(100);
  });
});
