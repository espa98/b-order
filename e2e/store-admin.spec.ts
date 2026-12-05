// 9단계 화면. 역할을 바꾸므로 시드 서점 대신 테스트마다 새 서점·계정을 service role로 만든다(로컬 전용).
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";
// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

function env() {
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost", "127.0.0.1"]).toContain(new URL(url).hostname);
  return { url, anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, service: process.env.SUPABASE_SERVICE_ROLE_KEY! };
}

async function makeStore(tag: string) {
  const { url, anon, service } = env();
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const user = async (name: string) => {
    const email = `${name}-${tag}@e2e.test`;
    const { data, error } = await admin.auth.admin.createUser({
      email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: `${name}${tag}` },
    });
    expect(error).toBeNull();
    return { email, id: data.user!.id, name: `${name}${tag}` };
  };
  const [owner, newbie] = [await user("owner"), await user("newbie")];
  const slug = `e2e-adm-${tag}`;
  const store = await admin.from("stores").insert({ name: `관리 ${tag}`, slug, status: "active", plan_id: "pro" }).select("id").single();
  expect(store.error).toBeNull();
  expect((await admin.from("memberships").insert({ store_id: store.data!.id, user_id: owner.id, role: "owner" })).error).toBeNull();

  // 판매 1건
  const client = createClient(url, anon, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: owner.email, password: PASSWORD });
  const rpc = async <T>(name: string, args: object) => {
    const { data, error } = await client.rpc(name, args);
    expect(error).toBeNull();
    return data as T;
  };
  const books = await rpc<{ id: string }[]>("create_book", { p_store: store.data!.id, p_book: { title: "=수식 같은 제목", price: 12000 } });
  const customer = await rpc<string>("save_customer", { p_store: store.data!.id, p_data: { name: "손님", phone: "010-1234-5678" } });
  const order = await rpc<{ order_id: string }>("create_order", {
    p_store: store.data!.id, p_customer: customer, p_items: [{ book_id: books[0].id, quantity: 1 }], p_channel: "visit",
    p_idem_key: crypto.randomUUID(),
  });
  await rpc("complete_order", { p_order: order.order_id, p_payment_method: "card", p_allow_negative: true });
  return { slug, owner, newbie };
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test("대시보드·통계·설정·직원·양도·감사", async ({ page, browser, request }, info) => {
  test.setTimeout(240_000);
  const tag = `${Date.now().toString().slice(-8)}${info.project.name === "desktop" ? "d" : "m"}`;
  const { slug, owner, newbie } = await makeStore(tag);
  const base = `/s/${slug}`;
  await login(page, owner.email);

  await page.goto(`${base}/dashboard`);
  await expect(page.getByRole("list", { name: "요약" }).getByRole("listitem")).toHaveCount(5);
  await expect(page.getByRole("list", { name: "요약" })).toContainText("12,000원");
  await expect(page.getByRole("region", { name: "재고 부족 도서" })).toContainText("=수식 같은 제목");
  await expect(page.getByRole("region", { name: "반품 처리 대기" })).toBeVisible();
  await noOverflow(page);

  await page.goto(`${base}/sales`);
  await expect(page.getByRole("table", { name: "기간별 표" })).toContainText("12,000원");
  await expect(page.getByRole("figure")).toContainText("일별 순매출");
  await noOverflow(page);
  await page.getByRole("link", { name: "도서별" }).click();
  await expect(page.getByRole("table", { name: "도서별 표" })).toContainText("=수식 같은 제목");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "CSV 내려받기" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^판매통계_도서별_.*\.csv$/);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv.startsWith("﻿도서 코드,제목,")).toBe(true);
  expect(csv).toContain("'=수식 같은 제목");
  for (const tab of ["channel", "supplier"]) {
    await page.goto(`${base}/sales?tab=${tab}&period=week`);
    await expect(page.getByRole("heading", { name: "판매 통계" })).toBeVisible();
    await noOverflow(page);
  }

  await page.goto(`${base}/settings/store`);
  const template = page.getByLabel("수령 안내 템플릿");
  // dev 서버는 하이드레이션 전의 입력을 버릴 수 있다
  await expect(async () => {
    await template.fill("안녕하세요 ");
    await page.getByRole("button", { name: "{서점명}" }).click();
    // 모든 서점 문구에 {보관마감일}이 있다고 보는 pgTAP이 있어 남겨 둔다
    await page.getByRole("button", { name: "{보관마감일}" }).click();
    await expect(template).toHaveValue("안녕하세요 {서점명}{보관마감일}", { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByLabel("안내 문구 미리보기")).toContainText(`안녕하세요 관리 ${tag}`);
  await page.getByLabel("주문번호 접두어").fill("EE");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("매장 정보를 저장했어요.")).toBeVisible();
  await page.getByLabel("로고 (2MB 이하)").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "올리기" }).click();
  const logo = page.getByRole("img", { name: "현재 로고" });
  await expect(logo).toBeVisible();
  expect((await request.get((await logo.getAttribute("src"))!)).status()).toBe(200);
  await noOverflow(page);

  // 초대 → 메일의 링크로 수락
  await page.goto(`${base}/settings/members`);
  await expect(async () => {
    await page.getByLabel("초대할 이메일").fill(newbie.email);
    await page.getByRole("button", { name: "+ 직원 초대" }).click();
    await expect(page.getByRole("list", { name: "대기 중 초대 목록" })).toContainText(newbie.email, { timeout: 10_000 });
  }).toPass({ timeout: 40_000 });
  await noOverflow(page);
  const mails = await (await request.get(`http://127.0.0.1:4524/resend/emails?to=${encodeURIComponent(newbie.email)}`)).json();
  const link = /\/invite\/[0-9a-f]{64}/.exec(mails.at(-1).text)![0];

  const other = await browser.newContext({ viewport: page.viewportSize() });
  const staff = await other.newPage();
  await login(staff, newbie.email);
  await staff.goto(link);
  await staff.getByRole("button", { name: "초대 수락" }).click();
  await expect(staff).toHaveURL(new RegExp(`${base}$`), { timeout: 30_000 });

  // 대표 양도
  await page.reload();
  await expect(async () => {
    await page.getByLabel("받을 직원").selectOption({ index: 1 });
    await page.getByLabel("내 비밀번호").fill("wrong-password");
    await page.getByRole("button", { name: "양도 요청" }).click();
    await expect(page.getByText("비밀번호가 올바르지 않아요.")).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 40_000 });
  await page.getByLabel("내 비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "양도 요청" }).click();
  await expect(page.getByRole("button", { name: "요청 취소" })).toBeVisible();

  await staff.goto(`${base}/dashboard`);
  await expect(staff.getByRole("region", { name: "대표 양도 요청" })).toBeVisible();
  await staff.goto(base);
  const dialog = staff.getByRole("dialog", { name: "대표 권한 받기" });
  await expect(async () => {
    await staff.getByRole("button", { name: "확인하기" }).click({ timeout: 2_000 });
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await dialog.getByLabel("비밀번호").fill(PASSWORD);
  await dialog.getByRole("button", { name: "수락" }).click();
  // 모달이 열린 동안은 배경이 접근성 트리에서 빠지므로 먼저 닫히는 것을 기다린다
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  await expect(staff.getByRole("region", { name: "대표 양도 요청" })).toHaveCount(0, { timeout: 30_000 });

  await page.goto(`${base}/settings/members`);
  await expect(page.getByText("이 작업은 대표만 할 수 있어요.")).toBeVisible();

  // 새 대표가 이전 대표를 해제
  await staff.goto(`${base}/settings/members`);
  const confirm = staff.getByRole("alertdialog", { name: `${owner.name}님을 해제할까요?` });
  await expect(async () => {
    await staff.getByRole("button", { name: "해제", exact: true }).click({ timeout: 2_000 });
    await expect(confirm).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await confirm.getByRole("button", { name: "해제", exact: true }).click();
  await expect(staff.getByRole("table", { name: "멤버" })).not.toContainText(owner.email);

  await staff.goto(`${base}/settings/audit`);
  const log = staff.getByRole("table", { name: "감사 이력" });
  for (const text of ["설정 변경", "주문번호 접두어: OB → EE", "직원 초대", "초대 수락", "대표 양도 수락", "직원 해제", owner.name]) {
    await expect(log).toContainText(text);
  }
  await noOverflow(staff);

  // 해제된 사람의 이름이 주문 목록·처리 이력에 남는다
  await staff.goto(`${base}/orders?status=completed`);
  const list = staff.viewportSize()!.width < 768 ? staff.getByRole("list", { name: "주문 카드" }) : staff.getByRole("table", { name: "주문 목록" });
  if (staff.viewportSize()!.width >= 768) await expect(list).toContainText(owner.name);
  await list.getByRole("link").first().click();
  await expect(staff.getByText(`담당 ${owner.name}`)).toBeVisible({ timeout: 30_000 });
  await expect(staff.getByText(new RegExp(`· ${owner.name}`)).first()).toBeVisible();
  await other.close();

  await page.goto(`${base}/dashboard`);
  await expect(page).toHaveURL(new RegExp(`${base}$`));
});
