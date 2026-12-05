// seed.sql이 적용된 Supabase가 필요하다(supabase start + db reset, .env.local).
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
}

test("직원A는 로그인하면 자기 서점으로 간다", async ({ page }) => {
  await login(page, "staff-a@b-order.test");
  await expect(page).toHaveURL(/\/s\/store-a$/);
  await expect(page.getByRole("heading", { name: "서점 A" })).toBeVisible();
});

test("직원A가 서점 B 백오피스를 열면 서점 B 랜딩으로 간다", async ({ page }) => {
  await login(page, "staff-a@b-order.test");
  await expect(page).toHaveURL(/\/s\/store-a$/);
  await page.goto("/s/store-b/orders");
  await expect(page).toHaveURL(/\/s\/store-b$/);
  await expect(page.getByRole("heading", { name: "서점 B" })).toBeVisible();
  await expect(page.getByRole("link", { name: "대시보드" })).toHaveCount(0);
});

test("방문자는 백오피스에 들어갈 수 없다", async ({ page }) => {
  await page.goto("/s/store-a/dashboard");
  await expect(page).toHaveURL(/\/s\/store-a$/);
  await expect(page.getByRole("link", { name: "직원 로그인" })).toBeVisible();
});

test("직원에게는 대표 전용 메뉴가 없고 주소로 열면 거절된다", async ({ page, viewport }) => {
  await login(page, "staff-a@b-order.test");
  await expect(page).toHaveURL(/\/s\/store-a$/);
  await page.goto("/s/store-a/supplier-returns");
  await expect(page.getByText("이 작업은 대표만 할 수 있어요.")).toBeVisible();
  await expect(page.locator('a[href$="/supplier-returns"], a[href$="/settings/store"]')).toHaveCount(0);

  const phone = viewport!.width < 768;
  await expect(page.getByRole("navigation", { name: "하단 메뉴" })).toBeVisible({ visible: phone });
  await expect(page.getByRole("navigation", { name: "백오피스 메뉴" })).toBeVisible({ visible: !phone });
  // 가로 넘침 없음
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("슈퍼유저는 /admin으로 간다", async ({ page }) => {
  await login(page, "super@b-order.test");
  await expect(page).toHaveURL(/\/admin\/stores$/);
});

test("소속 없는 계정은 /no-store로 간다", async ({ page }) => {
  await login(page, "nobody@b-order.test");
  await expect(page).toHaveURL(/\/no-store$/);
});

test("다른 서점 소속 계정은 초대를 수락할 수 없다", async ({ page }) => {
  await login(page, "staff-b@b-order.test");
  await expect(page).toHaveURL(/\/s\/store-b$/);
  await page.goto("/invite/seed-invite-store-a-nobody");
  await expect(page.getByRole("heading", { name: "초대받은 이메일로 로그인해 주세요." })).toBeVisible();
  await expect(page.getByRole("button", { name: "초대 수락" })).toHaveCount(0);
});

test("로그인을 5번 실패하면 대기 안내가 나온다", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("이메일").fill("staff-a@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill("wrong-password");
  const button = page.getByRole("button", { name: "로그인" });
  for (let i = 0; i < 4; i++) {
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), button.click()]);
    await expect(page.getByText("이메일 또는 비밀번호가 올바르지 않아요.")).toBeVisible();
    await expect(button).toBeEnabled();
  }
  await button.click();
  await expect(page.getByText(/5번 실패했어요/)).toBeVisible();
});
