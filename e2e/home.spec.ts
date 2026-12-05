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
