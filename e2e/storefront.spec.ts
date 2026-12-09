// seed.sql이 적용된 Supabase가 필요하다. 예스24는 목 서버(e2e/yes24-mock.mjs).
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";
// 서점 A 판매가, 도서 코드, 재고 표시, 예스24 판매가
const MEMBER_ONLY = ["13,500", "13500", "18,000", "18000", "OB-B000001", "재고 ", "12345", "12,345"];

test.beforeEach(async ({ page }) => {
  // 표지는 실제 예스24로 나가지 않게 막는다
  await page.route("https://image.yes24.com/**", (route) => route.abort());
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill("staff-a@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
}

async function search(page: Page, text: string) {
  await page.getByLabel("도서 검색").fill(text);
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page).toHaveURL(/\/search\?q=/);
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

async function expectNoMemberData(page: Page) {
  const html = await page.content();
  // 숫자는 앞뒤가 숫자·소수점이 아닐 때만 잡는다(개발 모드 HTML의 렌더 시간 소수에 우연히 섞인다)
  for (const secret of MEMBER_ONLY) expect(html, secret).not.toMatch(new RegExp(`(?<![0-9.])${secret}(?![0-9.])`));
  await expect(page.getByRole("button", { name: /주문|콘텐츠/ })).toHaveCount(0);
}

test("방문자: 순위·검색·상세에 정가만 나온다", async ({ page }) => {
  await page.goto("/s/store-a");
  await expect(page.getByRole("link", { name: "오후의 서점" })).toBeVisible();
  await expect(page.getByText("15,000원").first()).toBeVisible();
  await expect(page.getByText(/집계 기준 .* 갱신/)).toBeVisible();
  await expect(page.getByLabel("매장에 있는 책만")).toHaveCount(0);
  await expectNoMemberData(page);
  await noOverflow(page);

  await page.goto("/s/store-a?tab=steady");
  await expect(page.getByLabel("분야").locator("option")).toHaveText(["전체", "소설"]);
  await expect(page.getByText("2026-01-02").first()).toBeVisible();
  await noOverflow(page);
  await page.goto("/s/store-a");

  await search(page, "서점");
  await expect(page.getByText("‘서점’ 검색 결과 2권")).toBeVisible();
  await expect(page.getByText("15,000원")).toBeVisible();
  await expectNoMemberData(page);
  await noOverflow(page);

  await page.getByRole("link", { name: "오후의 서점" }).click();
  await expect(page.getByRole("link", { name: "예스24에서 보기" })).toHaveAttribute(
    "href", "https://www.yes24.com/product/goods/900001");
  await expect(page.getByText("이 서점의 도서")).toHaveCount(0);
  await expectNoMemberData(page);
  await noOverflow(page);
});

test("방문자: 예스24 오류와 빈 결과 안내", async ({ page }) => {
  await page.goto("/s/store-a/search?q=%EC%9E%A5%EC%95%A0");
  await expect(page.getByRole("alert").filter({ hasText: "도서 정보를 불러오지 못했어요." })).toBeVisible();
  await search(page, "zzzz");
  await expect(page.getByText("검색 결과가 없어요")).toBeVisible();
});

test("직원A: 같은 화면에 판매가·재고·도서 코드·구분명이 나온다", async ({ page }) => {
  await login(page);
  await search(page, "서점");
  const variants = page.getByRole("list", { name: "오후의 서점 서점 도서" });
  await expect(variants.getByText("OB-B000001")).toBeVisible();
  await expect(variants.getByText("OB-B000002")).toBeVisible();
  await expect(variants.getByText("[사인본]")).toBeVisible();
  await expect(variants.getByText("13,500원")).toBeVisible();
  await expect(variants.getByText("18,000원")).toBeVisible();
  await expect(variants.getByText("없음")).toHaveCount(2); // 시드 재고 0
  await expect(page.getByText("미등록")).toBeVisible();
  await expect(page.getByRole("button", { name: "주문", exact: true }).first()).toBeEnabled();
  await noOverflow(page);

  await variants.page().getByRole("link", { name: "오후의 서점" }).click();
  await expect(page.getByRole("heading", { name: "이 서점의 도서" })).toBeVisible();
  await expect(page.getByText("13,500원")).toBeVisible();
  await expect(page.getByText(/기다리는 주문 \d+건/)).toBeVisible();
  await expect(page.getByRole("button", { name: "주문 등록" }).last()).toBeVisible();
  await noOverflow(page);
});

test("직원A: 도서 코드 검색과 매장에 있는 책만", async ({ page }) => {
  await login(page);
  await search(page, "OB-B000002");
  await expect(page.getByText("‘OB-B000002’ 검색 결과 1권")).toBeVisible();
  await expect(page.getByText("18,000원")).toBeVisible();

  await page.getByLabel("매장에 있는 책만").check();
  await search(page, "작은 책방"); // 예스24 목에는 없는 서점 도서
  await expect(page).toHaveURL(/store=1/);
  await expect(page.getByText("작은 책방 일지")).toBeVisible();
  await expect(page.getByText("15,120원")).toBeVisible();
});
