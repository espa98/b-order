import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { Storefront } from "@/lib/store/storefront";
import { StoreHeader } from "./header";

// 머리글이 거쳐 import하는 서버 전용 표시는 테스트에서는 비운다
vi.mock("server-only", () => ({}));

const visitor = (logo_url: string | null) =>
  ({ base: "/s/demo", store: { name: "데모서점", phone: null, logo_url }, member: null }) as unknown as Storefront;

test("로고가 없는 서점은 이름 옆에 기본 서점 아이콘을 보여 준다", () => {
  const html = renderToStaticMarkup(<StoreHeader {...visitor(null)} />);

  expect(html).toMatch(/<svg[^>]*lucide-store/);
});

test("상단 바의 내용은 폭 1440px 안에서 가운데 정렬한다", () => {
  const html = renderToStaticMarkup(<StoreHeader {...visitor(null)} />);

  expect(html).toMatch(/<header[^>]*><div class="[^"]*mx-auto[^"]*max-w-\[1440px\]/);
});
