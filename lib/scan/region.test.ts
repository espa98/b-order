import { expect, test } from "vitest";
import { guideRect, sharpen } from "./region";

test("화면(16:9, 가운데 맞춤)에 보이는 안내 틀이 영상의 어느 부분인지 계산한다", () => {
  // 세로 영상 1080x1920: 화면에는 가운데 1080x607.5만 보이고, 틀은 그 가로 70%·세로 40%
  expect(guideRect(1080, 1920)).toEqual({ x: 162, y: 839, width: 756, height: 243 });
  expect(guideRect(1920, 1080)).toEqual({ x: 288, y: 324, width: 1344, height: 432 });
});

test("선명화: 흐려진 막대 경계의 밝고 어두움을 벌린다", () => {
  const row = [200, 200, 150, 100, 100];
  const pixels = new Uint8ClampedArray(row.flatMap((v) => [v, v, v, 255]));

  sharpen(pixels, row.length);

  expect([0, 1, 2, 3, 4].map((i) => pixels[i * 4])).toEqual([200, 238, 150, 62, 100]);
});

test("선명화 간격: 확대한 만큼 떨어진 점과 비교한다", () => {
  const row = [200, 200, 200, 150, 100, 100, 100];
  const pixels = new Uint8ClampedArray(row.flatMap((v) => [v, v, v, 255]));

  sharpen(pixels, row.length, 2);

  expect([0, 1, 2, 3, 4, 5, 6].map((i) => pixels[i * 4])).toEqual([200, 238, 255, 150, 25, 62, 100]);
});
