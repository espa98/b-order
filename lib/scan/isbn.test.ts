import { expect, test } from "vitest";
import { isbnFromBarcode } from "./isbn";

test("978·979로 시작하고 검사 숫자가 맞는 13자리만 ISBN으로 받는다", () => {
  expect(isbnFromBarcode("9788936434120")).toBe("9788936434120");
  expect(isbnFromBarcode("9791190090018")).toBe("9791190090018");
  expect(isbnFromBarcode("8801234567893")).toBeNull(); // 일반 상품 바코드
  expect(isbnFromBarcode("9788936434121")).toBeNull(); // 잘못 읽힘
  expect(isbnFromBarcode("03810")).toBeNull(); // 가격 부가기호
});
