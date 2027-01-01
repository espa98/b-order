import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import BookDetailPage from "./page";

const yes24 = vi.hoisted(() => ({ calls: 0 }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.mock("@/lib/store/storefront", () => ({
  loadStorefront: async () => ({ slug: "demo", base: "/s/demo", store: { is_open: true }, member: null }),
}));
vi.mock("@/lib/yes24/server", () => ({ yes24Search: async () => null, yes24Detail: async () => null }));
vi.mock("@/lib/books/search", () => ({
  detailForMember: async () => null,
  detailForVisitor: async () => {
    yes24.calls += 1;
    return { book: null, externalError: false };
  },
}));
vi.mock("@/lib/books/store-repo", () => ({ storeBookRepo: async () => null }));
vi.mock("@/components/storefront/header", () => ({ StoreHeader: () => null }));

const open = () =>
  BookDetailPage({ params: Promise.resolve({ slug: "demo", isbn: "9788936434120" }), searchParams: Promise.resolve({}) });

test("방문자의 도서 상세는 IP당 분당 20회까지만 조회하고, 넘으면 E-RATE를 보여 준다", async () => {
  for (let i = 0; i < 20; i++) await open();
  expect(yes24.calls).toBe(20);

  const html = renderToStaticMarkup(await open());

  expect(yes24.calls).toBe(20);
  expect(html).toMatch(/잠시 후 다시 시도해 주세요\. \(\d+초 후 가능\)/);
});
