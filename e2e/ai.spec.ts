// AI 검색·콘텐츠·내 주문 현황. Gemini·예스24는 목 서버(e2e/yes24-mock.mjs).
// 질문마다 번호를 붙여 10분 캐시에 걸리지 않게 한다.
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";

test.beforeEach(async ({ page }) => {
  await page.route("https://image.yes24.com/**", (route) => route.abort());
});

async function login(page: Page, email = "staff-a@b-order.test") {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/s\/store-a$/);
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test("방문자: AI로 찾기 → 조건과 정가만 → 일반 검색", async ({ page }, info) => {
  await page.goto("/s/store-a");
  const question = `초등 과학책 ${info.project.name} ${Date.now()}`;
  await page.getByLabel("도서 검색").fill(question);
  await page.getByRole("button", { name: /AI로 찾기/ }).click();
  await expect(page).toHaveURL(/\/ai-search\?q=/);

  const list = page.getByRole("list", { name: "AI 추천 도서" });
  await expect(list).toContainText("오후의 서점", { timeout: 30_000 });
  await expect(list).toContainText("15,000원");
  await expect(page.getByRole("list", { name: "적용한 조건" })).toContainText("초등 고학년");
  await expect(page.getByText("조건을 조금 넓혀 볼까요?")).toBeVisible(); // 3권 미만
  const html = await page.content();
  for (const secret of ["13,500", "18,000", "OB-B000001", "재고 "]) expect(html, secret).not.toContain(secret);
  await expect(page.getByRole("button", { name: /^(주문|콘텐츠)$/ })).toHaveCount(0);
  await noOverflow(page);

  await expect(page.getByRole("link", { name: "일반 검색으로 보기" })).toHaveAttribute("href", /\/search\?q=/);
});

test("AI가 실패하면 안내와 일반 검색 버튼", async ({ page }) => {
  await page.goto(`/s/store-a/ai-search?q=${encodeURIComponent(`장애 상황 ${Date.now()}`)}`);
  const alert = page.getByRole("alert").filter({ hasText: "지금은 AI 검색이 어려워요" });
  await expect(alert).toBeVisible({ timeout: 30_000 });
  await alert.getByRole("link", { name: "일반 검색으로 보기" }).click();
  await expect(page).toHaveURL(/\/search\?q=%EC%9E%A5%EC%95%A0/);
});

test("직원: AI 결과에 판매가·재고, [콘텐츠] → 초안 → 저장 → 목록", async ({ page }, info) => {
  test.slow();
  await login(page);
  await page.goto(`/s/store-a/ai-search?q=${encodeURIComponent(`직원 과학책 ${info.project.name} ${Date.now()}`)}`);
  const list = page.getByRole("list", { name: "AI 추천 도서" });
  await expect(list).toContainText("13,500원", { timeout: 30_000 });

  // 같은 ISBN 두 건: [콘텐츠]는 M-01부터
  await list.getByRole("button", { name: "콘텐츠", exact: true }).first().click();
  const picker = page.getByRole("dialog", { name: "도서 선택" });
  await picker.getByRole("button", { name: /OB-B000002/ }).click();
  await expect(page).toHaveURL(/\/contents\/new\?book=OB-B000002/, { timeout: 30_000 });
  await expect(page.getByText("가격·재고·인용·수상 정보는 게시 전에 꼭 확인해 주세요.")).toBeVisible();
  await expect(page.getByText(/남은 AI \d+회/)).toBeVisible();

  await page.getByLabel("대상 독자").fill("30대");
  await page.getByRole("button", { name: /초안 만들기/ }).click();
  const body = page.getByLabel("내용", { exact: true });
  await expect(body).toHaveValue(/목 초안입니다[^]*#책추천/, { timeout: 30_000 });

  await page.getByText("매장 POP", { exact: true }).click();
  await page.getByRole("button", { name: /다시 만들기/ }).click();
  const options = page.getByRole("list", { name: "POP 시안" });
  await expect(options.getByRole("listitem")).toHaveCount(3);
  await options.getByRole("button", { name: "2안 쓰기" }).click();
  await expect(body).toHaveValue("두 번째 안");

  // 생성에 실패해도 입력과 편집 중인 글은 남는다
  await page.getByLabel(/서점 메모/).fill("장애");
  await page.getByRole("button", { name: /다시 만들기/ }).click();
  await expect(page.getByText("초안을 만들지 못했어요. 직접 작성하거나 다시 시도해 주세요")).toBeVisible({ timeout: 30_000 });
  await expect(body).toHaveValue("두 번째 안");
  const mark = `E2E글 ${info.project.name} ${Date.now()}`;
  await body.fill(mark);
  await noOverflow(page);

  await page.getByRole("button", { name: "저장" }).click();
  await expect(page).toHaveURL(/\/contents$/, { timeout: 30_000 });
  const row = page.getByRole("row").filter({ hasText: mark });
  await expect(row).toContainText("매장 POP");
  await row.getByRole("link").click();
  await expect(page.getByLabel("내용", { exact: true })).toHaveValue(mark, { timeout: 30_000 });
  await page.getByRole("button", { name: "삭제" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
  await expect(page).toHaveURL(/\/contents$/);
});

test("랜딩의 내 주문 현황 숫자는 주문 목록 건수와 같다", async ({ page }) => {
  test.slow();
  await login(page, "owner-a@b-order.test");
  const summary = page.getByRole("region", { name: "내 주문 현황" });
  await expect(summary.getByText("서점 전체")).toBeVisible();
  await noOverflow(page);

  for (const [label, tab] of [["입고확정", "입고대기"], ["오늘 등록", "전체"]] as const) {
    await page.goto("/s/store-a");
    const card = summary.getByRole("link").filter({ hasText: label }).first();
    const count = await card.locator("strong").innerText();
    await card.click();
    await expect(page).toHaveURL(/\/orders\?.*assignee=mine/, { timeout: 30_000 });
    // 다른 테스트가 그사이 주문을 만들 수 있어 이상(≥)으로 본다
    const text = await page.getByRole("navigation", { name: "상태 탭" }).getByRole("link", { name: new RegExp(`^${tab} \\d+$`) }).innerText();
    expect(Number(text.split(" ").pop())).toBeGreaterThanOrEqual(Number(count));
  }
});

test("직원에게는 서점 전체 줄이 없다", async ({ page }) => {
  await login(page);
  const summary = page.getByRole("region", { name: "내 주문 현황" });
  await expect(summary).toBeVisible();
  await expect(summary.getByText("서점 전체")).toHaveCount(0);
});
