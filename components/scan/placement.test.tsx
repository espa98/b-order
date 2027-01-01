import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { BookForm } from "@/components/inventory/book-form";
import { ReceiptEditor } from "@/components/inventory/receipt-editor";
import { OrderEditor } from "@/components/orders/order-editor";
import { PurchaseOrderEditor } from "@/components/purchase/po-editor";

// 화면 밖의 것(라우터·알림·서버 액션)은 비운다
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/toast", () => ({ useToast: () => () => {} }));
vi.mock("@/app/actions/orders", () => ({}));
vi.mock("@/app/actions/stock", () => ({}));
vi.mock("@/app/actions/purchase", () => ({}));
vi.mock("server-only", () => ({}));

const SCAN = "카메라로 바코드 찍기";
// 빈 화면을 그리는 데 필요한 값만 넘긴다
const props = <P,>(values: object) => values as P;

test("주문 등록의 도서 입력에 카메라 스캔이 있다", () => {
  expect(renderToStaticMarkup(<OrderEditor {...props<React.ComponentProps<typeof OrderEditor>>({ slug: "demo", members: [], myId: "u", initialBooks: [] })} />)).toContain(SCAN);
});

test("입고 전표의 품목 입력에 카메라 스캔이 있다", () => {
  expect(renderToStaticMarkup(<ReceiptEditor {...props<React.ComponentProps<typeof ReceiptEditor>>({ slug: "demo", storeName: "서점", suppliers: [], today: "2027-01-01" })} />)).toContain(SCAN);
});

test("발주서의 품목 입력에 카메라 스캔이 있다", () => {
  const draft = { supplierId: "", expectedAt: "", memo: "", lines: [] };
  expect(renderToStaticMarkup(<PurchaseOrderEditor {...props<React.ComponentProps<typeof PurchaseOrderEditor>>({ slug: "demo", suppliers: [], draft })} />)).toContain(SCAN);
});

test("도서 등록의 찾기 입력에 카메라 스캔이 있다", () => {
  expect(renderToStaticMarkup(<BookForm slug="demo" suppliers={[]} />)).toContain(SCAN);
});
