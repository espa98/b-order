import { describe, expect, it } from "vitest";
import { MAX_IMPORT_ROWS, normalizeIsbn, parseImportCsv, splitCsv } from "./import";

describe("splitCsv", () => {
  it("BOM·따옴표·CRLF와 구분자를 처리한다", () => {
    expect(splitCsv('\uFEFFISBN,재고수량\r\n"978-89",3\r\n\r\n9788966260959,"1,000"\r\n')).toEqual([
      ["ISBN", "재고수량"], ["978-89", "3"], ["9788966260959", "1,000"],
    ]);
    expect(splitCsv("ISBN;수량\n9788966260959;2")).toEqual([["ISBN", "수량"], ["9788966260959", "2"]]);
  });
});

describe("normalizeIsbn", () => {
  it("하이픈·ISBN10을 정리하고 지수 형식은 안내한다", () => {
    expect(normalizeIsbn("978-89-6626-095-9")).toEqual({ isbn13: "9788966260959" });
    expect(normalizeIsbn("8966260950")).toEqual({ isbn13: "9788966260959" });
    expect(normalizeIsbn("9.79E+12")).toMatchObject({ error: expect.stringContaining("지수") });
    expect(normalizeIsbn("abc")).toMatchObject({ error: expect.any(String) });
  });
});

describe("parseImportCsv", () => {
  it("머리글을 찾아 ISBN·재고수량 열을 읽는다", () => {
    const { rows } = parseImportCsv("재고수량,ISBN\n3,9788966260959\n,9788966260959");
    expect(rows).toEqual([
      { line: 2, isbn13: "9788966260959", qty: 3 },
      { line: 3, isbn13: "9788966260959", qty: 0 },
    ]);
  });
  it("머리글이 없어도 첫 열 ISBN, 둘째 열 수량으로 읽는다", () => {
    expect(parseImportCsv("9788966260959,2").rows).toEqual([{ line: 1, isbn13: "9788966260959", qty: 2 }]);
  });
  it("잘못된 줄은 이유와 함께 돌려준다", () => {
    const { rows } = parseImportCsv("ISBN,재고수량\nxyz,1\n9788966260959,-1");
    expect(rows[0].error).toBeTruthy();
    expect(rows[1].error).toMatch(/재고수량/);
  });
  it("건수 상한과 빈 파일을 거절한다", () => {
    const many = ["ISBN", ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => "9788966260959")].join("\n");
    expect(parseImportCsv(many).error).toMatch(/200/);
    expect(parseImportCsv("").error).toBeTruthy();
  });
});
