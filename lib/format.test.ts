import { describe, expect, it } from "vitest";
import { formatRemaining } from "./format";

describe("남은 시간", () => {
  const now = Date.parse("2026-12-05T00:00:00Z");
  it("시:분으로 보여 주고 지난 시간은 00:00", () => {
    expect(formatRemaining("2026-12-08T00:00:00Z", now)).toBe("72:00");
    expect(formatRemaining("2026-12-05T01:04:30Z", now)).toBe("01:05");
    expect(formatRemaining("2026-12-04T00:00:00Z", now)).toBe("00:00");
  });
});
