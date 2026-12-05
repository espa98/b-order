import { describe, expect, it } from "vitest";
import { errorCode } from "./external-errors";

const of = (detail: string) => errorCode({ detail });

describe("errorCode", () => {
  it("상태 코드와 오류 코드는 남긴다", () => {
    expect(of("/goods/itemList 500 SERVER_001")).toBe("/goods/itemList 500 SERVER_001");
    expect(of("/category/list 429 ")).toBe("/category/list 429");
    expect(of("HTTP 429")).toBe("HTTP 429");
    expect(of("응답 없음 SAFETY")).toBe("응답 없음 SAFETY");
  });

  it("검색어·질문이 섞일 수 있는 원문은 남기지 않는다", () => {
    expect(of(`Unexpected token '홍', "홍길동 010-1234-5678" is not valid JSON`)).toBe("응답 형식 오류");
    expect(of("/goods/itemList 홍길동 검색 실패")).toBe("/goods/itemList 응답 형식 오류");
    expect(of("/goods/itemList The operation was aborted due to timeout")).toBe("/goods/itemList 시간 초과");
    expect(of("GEMINI_API_KEY가 설정되지 않았습니다.")).toBe("API 키 없음");
    expect(errorCode(new TypeError("fetch failed"))).toBe("연결 실패");
  });
});
