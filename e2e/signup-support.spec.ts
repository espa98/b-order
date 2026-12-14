// 11단계. S-14: 셀프 가입 → 첫 주문, 소속 계정은 가입 불가. S-15: 지원 접근 허용 전·중·72시간 후.
// seed.sql이 적용된 로컬 Supabase가 필요하다. 인증 메일은 Mailpit(54324)에서 읽는다.
import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const PASSWORD = "seed-only-Pass!2026";
const MAILPIT = "http://127.0.0.1:54324/api/v1";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

async function confirmationLink(request: APIRequestContext, email: string) {
  let link = "";
  await expect(async () => {
    const found = await (await request.get(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const message = await (await request.get(`${MAILPIT}/message/${found.messages[0].ID}`)).json();
    link = /href="([^"]*\/auth\/confirm[^"]*)"/.exec(message.HTML)![1].replaceAll("&amp;", "&");
  }).toPass({ timeout: 30_000 });
  return link;
}

test("S-14: 셀프 가입 → 첫 설정 → 첫 주문, 소속 계정은 가입 불가", async ({ page, request }, info) => {
  test.setTimeout(300_000);
  const tag = `${Date.now().toString().slice(-8)}${info.project.name === "desktop" ? "d" : "m"}`;
  const email = `self-${tag}@e2e.test`;
  const slug = `e2e-self-${tag}`;
  const storeName = `셀프 ${tag}`;

  // P-01 → P-04 1단계
  await page.goto("/");
  await page.getByRole("link", { name: "무료로 시작" }).click();
  await expect(page).toHaveURL(/\/signup$/, { timeout: 30_000 });
  await noOverflow(page);
  await expect(async () => {
    await page.getByLabel("이름").fill(`대표${tag}`);
    await page.getByLabel("이메일").fill(email);
    await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
    await page.getByLabel("비밀번호 확인").fill(PASSWORD);
    await page.getByLabel("이용약관과 개인정보 처리 위탁에 동의합니다").check();
    await page.getByRole("button", { name: "인증 메일 받기" }).click();
    await expect(page.getByText("인증 메일을 보냈어요.", { exact: false })).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 40_000 });

  // 2단계: 인증 후 서점 정보
  await page.goto(await confirmationLink(request, email));
  await expect(page).toHaveURL(/\/signup$/, { timeout: 30_000 });
  const address = page.getByLabel("주소용 영문 이름");
  const check = page.getByRole("status", { name: "주소 확인" });
  await expect(async () => {
    await address.fill("");
    await address.fill("store-a");
    await expect(check).toContainText("이미 사용 중", { timeout: 5_000 });
  }).toPass({ timeout: 40_000 });
  await expect(check.getByRole("button")).toHaveCount(2);
  await address.fill("admin");
  await expect(check).toContainText("예약된 주소");
  await address.fill(slug);
  await expect(check).toContainText("사용 가능");
  await page.getByLabel("서점 이름").fill(storeName);
  await expect(page.getByLabel("주문번호 접두어")).toHaveValue("EE");
  await expect(page.getByText(/미리보기: EE-\d{6}-001/)).toBeVisible();
  await noOverflow(page);
  await page.getByRole("button", { name: "다음" }).click();

  // 3단계 확인 → 서점 만들기 → L-01 멤버 + 첫 설정
  await expect(page.getByRole("heading", { name: "3. 확인" })).toBeVisible();
  await page.getByRole("button", { name: "서점 만들기" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${slug}$`), { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: storeName })).toBeVisible();
  const checklist = page.getByRole("region", { name: "첫 설정" });
  await expect(checklist).toContainText("0/4");

  await noOverflow(page);

  // 첫 설정은 홈에만 있다
  await page.goto(`/s/${slug}/dashboard`);
  await expect(page.getByRole("list", { name: "요약" })).toBeVisible();
  await expect(checklist).toHaveCount(0);
  await page.goto(`/s/${slug}`);

  // 도서 등록 → 첫 주문
  await checklist.getByRole("link", { name: /도서 등록/ }).click();
  await expect(page).toHaveURL(/\/books\/new$/, { timeout: 30_000 });
  await expect(async () => {
    await page.getByLabel("제목", { exact: true }).fill(`첫 책 ${tag}`);
    await page.getByLabel("판매가(원, 필수)").fill("12000");
    await page.getByRole("button", { name: "도서 등록", exact: true }).click();
    await expect(page).toHaveURL(/\/books\/EE-B\d+$/, { timeout: 30_000 });
  }).toPass({ timeout: 60_000 });
  const code = page.url().split("/").pop()!;

  await page.goto(`/s/${slug}/orders/new?book=${code}`);
  const dialog = page.getByRole("dialog", { name: "새 고객" });
  await expect(async () => {
    await page.getByRole("button", { name: "+ 새 고객" }).click({ timeout: 2_000 });
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await dialog.getByLabel("이름").fill("첫 손님");
  await dialog.getByLabel("연락처").fill("01011112222");
  await dialog.getByRole("button", { name: "저장" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "주문 등록", exact: true }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^EE-\d{6}-001$/);

  await page.goto(`/s/${slug}`);
  await expect(checklist).toContainText("2/4");

  // E-04 사용량: 기본 요금제로 30일 체험
  await page.goto(`/s/${slug}/settings/billing`);
  await expect(page.getByRole("region", { name: "현재 요금제" })).toContainText("체험 30일 남음");
  await expect(page.getByRole("progressbar", { name: "등록 도서" })).toBeVisible();
  await noOverflow(page);

  // 이미 소속이 있는 계정은 가입 불가
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: `이 계정은 이미 ${storeName} 소속이에요. 다른 이메일로 가입해 주세요.` })).toBeVisible();
  await expect(page.getByLabel("서점 이름")).toHaveCount(0);
});

test("S-15: 지원 접근 허용 전 → 허용 중(기록) → 72시간 후", async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["localhost", "127.0.0.1"]).toContain(new URL(url).hostname);
  const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const tag = `${Date.now().toString().slice(-8)}${info.project.name === "desktop" ? "d" : "m"}`;
  const slug = `e2e-sup-${tag}`;
  const email = `sup-${tag}@e2e.test`;
  const customer = `비밀손님${tag}`;

  const user = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: `대표${tag}` } });
  expect(user.error).toBeNull();
  const store = await service.from("stores").insert({ name: `지원 ${tag}`, slug, status: "active", plan_id: "pro" }).select("id").single();
  expect(store.error).toBeNull();
  const storeId = store.data!.id as string;
  expect((await service.from("memberships").insert({ store_id: storeId, user_id: user.data.user!.id, role: "owner" })).error).toBeNull();
  expect((await service.from("customers").insert({ store_id: storeId, name: customer, phone: "010-9999-1234", phone_normalized: "01099991234" })).error).toBeNull();

  await login(page, "super@b-order.test");
  const target = `/admin/support/${storeId}/customers`;
  const denied = page.getByText("대표의 허용이 필요해요");

  // 허용 전
  await page.goto(target);
  await expect(denied).toBeVisible();
  await expect(page.getByText(customer)).toHaveCount(0);

  // 대표가 켠다
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const owner = await context.newPage();
  await login(owner, email);
  await owner.goto(`/s/${slug}/settings/support`);
  const toggle = owner.getByRole("switch", { name: "지원 접근 허용 (72시간)" });
  await expect(async () => {
    if (!(await toggle.isChecked())) await toggle.click({ timeout: 2_000 });
    await expect(owner.getByText(/허용 중 · 남은 시간 7[12]:\d\d/)).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 40_000 });
  await noOverflow(owner);

  // 허용 중: A-01 [열람] → A-09
  await page.goto(`/admin/stores?q=${slug}`);
  await page.getByRole("link", { name: "열람" }).click();
  const band = page.getByRole("region", { name: "지원 접근" });
  await expect(band).toContainText(`읽기 전용 · 지원 ${tag} · 남은 시간`, { timeout: 30_000 });
  await noOverflow(page);
  await page.goto(target);
  await expect(page.getByRole("table", { name: "고객 목록" })).toContainText(customer);
  await expect(page.getByRole("table", { name: "고객 목록" })).toContainText("010-****-1234");
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await noOverflow(page);
  for (const path of ["orders", "books", "receipts", "contents", "sales"]) {
    await page.goto(`/admin/support/${storeId}/${path}`);
    await expect(band).toBeVisible();
    await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
    await noOverflow(page);
  }

  // 대표는 조회 기록을 본다
  await owner.reload();
  const log = owner.getByRole("table", { name: "조회 기록" });
  for (const screen of ["개요", "고객 목록", "주문 목록", "판매"]) await expect(log).toContainText(screen);

  // 72시간 후
  expect((await service.from("stores").update({ support_access_until: new Date(Date.now() - 1000).toISOString() }).eq("id", storeId)).error).toBeNull();
  await page.goto(target);
  await expect(denied).toBeVisible();
  await expect(page.getByText(customer)).toHaveCount(0);
  await expect(band).toHaveCount(0);

  // 먼저 끄기: 다시 켠 뒤 [지금 끄기] → 열람이 바로 닫힌다
  await owner.reload();
  await expect(async () => {
    if (!(await toggle.isChecked())) await toggle.click({ timeout: 2_000 });
    await expect(owner.getByRole("button", { name: "지금 끄기" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 40_000 });
  await page.goto(target);
  await expect(page.getByRole("table", { name: "고객 목록" })).toContainText(customer);
  await owner.getByRole("button", { name: "지금 끄기" }).click();
  await expect(owner.getByText("지금은 허용하지 않아요.")).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(denied).toBeVisible();
  await expect(page.getByText(customer)).toHaveCount(0);
  await context.close();
});
