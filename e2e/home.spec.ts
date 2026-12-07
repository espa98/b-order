import { expect, test } from "@playwright/test";

test("P-01: 서비스 소개, 요금제, 가입·로그인 링크", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "독립서점을 위한 주문 관리" })).toBeVisible();
  await expect(page.getByRole("link", { name: "무료로 시작" })).toHaveAttribute("href", "/signup");
  await expect(page.getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
  const plans = page.getByRole("region", { name: "요금제" });
  await expect(plans).toContainText("베이직");
  await expect(plans).not.toContainText("파일럿");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("P-01: 슈퍼유저 세션에서 [무료로 시작]을 눌러도 콘솔로 조용히 이동하지 않고 안내한다", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("이메일").fill("super@b-order.test");
  await page.getByLabel("비밀번호", { exact: true }).fill("seed-only-Pass!2026");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/admin\/stores$/, { timeout: 30_000 });

  await page.goto("/");
  await page.getByRole("link", { name: "무료로 시작" }).click();
  await expect(page).toHaveURL(/\/signup$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "슈퍼유저 계정으로 로그인되어 있어요. 서점 가입은 다른 이메일로 해 주세요." })).toBeVisible();
  await expect(page.getByRole("link", { name: "슈퍼유저 콘솔로" })).toHaveAttribute("href", "/admin/stores");
  await expect(page.getByLabel("서점 이름")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // 로그아웃하면 가입 화면으로 돌아와 계정 만들기가 보인다
  await page.getByRole("button", { name: "로그아웃하고 서점 가입" }).click();
  await expect(page).toHaveURL(/\/signup$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "서점 가입" })).toBeVisible();
  await expect(page.getByRole("button", { name: "인증 메일 받기" })).toBeVisible();
});
