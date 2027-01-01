import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ScanButton } from "./scan-button";

test("이름이 있고 44px 이상이며 폼을 제출하지 않는 카메라 버튼이다", () => {
  const html = renderToStaticMarkup(<ScanButton onIsbn={() => {}} />);

  expect(html).toMatch(/<button[^>]*type="button"/);
  expect(html).toContain('aria-label="카메라로 바코드 찍기"');
  expect(html).toMatch(/min-h-11[^"]*min-w-11|min-w-11[^"]*min-h-11/);
});
