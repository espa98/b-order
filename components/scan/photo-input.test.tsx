import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { PhotoInput } from "./photo-input";

vi.mock("@/lib/scan/photo", () => ({}));

test("기본 카메라로 사진을 찍어 읽는 44px 이상 입력이 있다", () => {
  const html = renderToStaticMarkup(<PhotoInput onIsbn={() => {}} />);

  expect(html).toMatch(/<input[^>]*type="file"[^>]*accept="image\/\*"[^>]*capture="environment"/);
  expect(html).toMatch(/<label[^>]*min-h-11[\s\S]*사진으로 읽기/);
});
