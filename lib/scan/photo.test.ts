import { afterEach, expect, test, vi } from "vitest";
import { isbnFromPhoto, isbnFromShots } from "./photo";

const ISBN = "9791190090018";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("크기·방향을 바꿔 가며 읽어 두 번 같은 값이 나온 ISBN을 준다", async () => {
  const tried: string[] = [];
  const isbn = await isbnFromShots(async ({ width, turned }) => {
    tried.push(`${width}${turned ? "↻" : ""}`);
    if (tried.length === 1) throw new Error("못 읽음");
    if (tried.length === 2) return "8801234567893"; // 일반 상품 바코드
    return ISBN;
  });

  expect(isbn).toBe(ISBN);
  expect(tried).toEqual(["1600", "1600↻", "1000", "1000↻"]);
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

test("한 번만 나온 값은 받지 않는다", async () => {
  const values = [ISBN, "9780306406157"];
  expect(await isbnFromShots(async () => values.shift() ?? "")).toBeNull();
});

test("자체 판독기도 두 크기에서 같은 값일 때만 받는다", async () => {
  const image = { width: 3000 };
  const small = { width: 2250 };
  vi.stubGlobal("createImageBitmap", vi.fn(async (source: unknown) => (source === image ? small : image)));
  const detect = vi.fn(async (source: unknown) => [{ rawValue: source === image ? ISBN : "9780306406157" }]);
  vi.stubGlobal("BarcodeDetector", class {
    static getSupportedFormats = async () => ["ean_13"];
    detect = detect;
  });
  vi.stubGlobal("document", undefined);

  // 두 값이 다르면 자체 판독 결과를 쓰지 않고 ZXing으로 넘어간다(여기서는 canvas가 없어 null)
  expect(await isbnFromPhoto({} as File)).toBeNull();
  expect(detect).toHaveBeenCalledWith(small);
});
