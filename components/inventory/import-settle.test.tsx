import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { ImportSettle } from "./import-settle";

// 화면 밖의 것(라우터·알림·서버 액션)은 비운다
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/toast", () => ({ useToast: () => () => {} }));
vi.mock("@/app/actions/stock", () => ({}));
vi.mock("./supplier-form", () => ({ SupplierButton: () => null }));

const books = (n: number) => Array.from({ length: n }, (_, i) =>
  ({ id: `b${i}`, bookCode: `B${i}`, title: `도서 ${i}`, author: "", listPrice: 10000, qty: 1 }));

test("대기 도서가 200종을 넘으면 첫 200종만 보여 주고 페이지를 넘긴다", () => {
  const html = renderToStaticMarkup(<ImportSettle slug="demo" books={books(450)} suppliers={[]} today="2027-01-01" />);

  expect(html.match(/id="qty-/g)).toHaveLength(200);
  expect(html).toContain("1 / 3 페이지");
  expect(html).toContain("다음 200종");
});
