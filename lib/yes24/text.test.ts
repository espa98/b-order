import { describe, expect, it } from "vitest";
import { plainText } from "./text";

describe("plainText", () => {
  it("태그를 걷어 내고 줄바꿈을 정리한다", () => {
    expect(plainText("<b>1장 깨끗한 코드</b>\r\n코드가 존재하리라<br/>나쁜 코드\r\n\r\n\r\n\r\n결론")).toBe(
      "1장 깨끗한 코드\n코드가 존재하리라\n나쁜 코드\n\n결론",
    );
  });
  it("엔티티를 풀고 빈 값은 null", () => {
    expect(plainText("A &amp; B &lt;C&gt;")).toBe("A & B <C>");
    expect(plainText("  <p> </p> ")).toBeNull();
    expect(plainText(null)).toBeNull();
  });
});
