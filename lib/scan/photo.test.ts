import { afterEach, expect, test, vi } from "vitest";
import { isbnFromPhoto, isbnFromShots } from "./photo";

const ISBN = "9791190090018";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("크기·방향을 바꿔 가며 읽어 처음 나온 ISBN을 준다", async () => {
  const tried: string[] = [];
  const isbn = await isbnFromShots(async ({ width, turned }) => {
    tried.push(`${width}${turned ? "↻" : ""}`);
    if (tried.length === 1) throw new Error("못 읽음");
    if (tried.length === 2) return "8801234567893"; // 일반 상품 바코드
    return ISBN;
  });

  expect(isbn).toBe(ISBN);
  expect(tried).toEqual(["1600", "1600↻", "1000"]);
});

test("어느 방법으로도 못 읽으면 null", async () => {
  expect(await isbnFromShots(async () => { throw new Error("못 읽음"); })).toBeNull();
});

test("사진은 기기 자체 판독기로 먼저 읽는다", async () => {
  const image = {};
  const detect = vi.fn(async () => [{ rawValue: "8801234567893" }, { rawValue: ISBN }]);
  vi.stubGlobal("createImageBitmap", vi.fn(async () => image));
  vi.stubGlobal("BarcodeDetector", class {
    static getSupportedFormats = async () => ["ean_13"];
    detect = detect;
  });

  expect(await isbnFromPhoto({} as File)).toBe(ISBN);
  expect(detect).toHaveBeenCalledWith(image);
});
