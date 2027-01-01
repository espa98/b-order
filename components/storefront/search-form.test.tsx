import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { SearchForm } from "./search-form";

test("카메라 스캔 버튼은 서점 멤버의 검색에만 있다", () => {
  expect(renderToStaticMarkup(<SearchForm base="/s/demo" member />)).toContain("카메라로 바코드 찍기");
  expect(renderToStaticMarkup(<SearchForm base="/s/demo" member={false} />)).not.toContain("카메라로 바코드 찍기");
});
