import { strFromU8, unzipSync, zipSync, strToU8 } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EXPORT_FILES, toCsv, type ExportKind } from "./export-csv";
import { getProvider } from "./provider";
import { mockProvider, mockSign } from "./providers/mock";
import { addMonth, daysLeft, pastDueText } from "./state";

afterEach(() => vi.unstubAllEnvs());

const event = { customerKey: "bo_x", paymentId: "pay_1", amount: 9900, status: "failed", failureCode: "CARD_DECLINED" };
const signed = (body: string, key = "secret-for-test") => new Headers({ "x-mock-signature": mockSign(body, key) });

describe("웹훅 서명 검증", () => {
  it("서명이 맞으면 이벤트로 바꾼다", () => {
    vi.stubEnv("BILLING_WEBHOOK_SECRET", "secret-for-test");
    const body = JSON.stringify(event);
    expect(mockProvider.parseWebhook(body, signed(body))).toMatchObject({ customerKey: "bo_x", paymentId: "pay_1", status: "failed" });
  });

  it("서명이 없거나 틀리거나 본문이 바뀌면 거절한다", () => {
    vi.stubEnv("BILLING_WEBHOOK_SECRET", "secret-for-test");
    const body = JSON.stringify(event);
    expect(mockProvider.parseWebhook(body, new Headers())).toBeNull();
    expect(mockProvider.parseWebhook(body, signed(body, "other-secret"))).toBeNull();
    expect(mockProvider.parseWebhook(body.replace("9900", "1"), signed(body))).toBeNull();
  });

  it("비밀값이 비어 있으면 빈 서명도 통과시키지 않는다", () => {
    vi.stubEnv("BILLING_WEBHOOK_SECRET", "");
    const body = JSON.stringify(event);
    expect(mockProvider.parseWebhook(body, new Headers({ "x-mock-signature": mockSign(body, "") }))).toBeNull();
  });

  it("모양이 다른 본문은 서명이 맞아도 거절한다", () => {
    vi.stubEnv("BILLING_WEBHOOK_SECRET", "secret-for-test");
    for (const bad of ["not json", JSON.stringify({ ...event, status: "refunded" }), JSON.stringify({ ...event, amount: "9900" })]) {
      expect(mockProvider.parseWebhook(bad, signed(bad))).toBeNull();
    }
  });
});

describe("결제사 선택", () => {
  it("설정이 없으면 결제 준비 중(null)", async () => {
    vi.stubEnv("BILLING_PROVIDER", "");
    expect(await getProvider()).toBeNull();
  });

  it("운영에서는 테스트 결제사를 쓸 수 없다", async () => {
    vi.stubEnv("BILLING_PROVIDER", "mock");
    vi.stubEnv("NODE_ENV", "production");
    expect(await getProvider()).toBeNull();
    vi.stubEnv("NODE_ENV", "development");
    expect((await getProvider())?.id).toBe("mock");
  });

  it("아직 구현하지 않은 결제사는 null", async () => {
    vi.stubEnv("BILLING_PROVIDER", "toss");
    expect(await getProvider()).toBeNull();
  });
});

describe("테스트 결제사의 결제", () => {
  it("ok 카드는 성공, fail 카드는 실패하고 같은 주문은 같은 결제 ID를 낸다", async () => {
    const ok = await mockProvider.issueBillingKey({ customerKey: "bo_x", authKey: "ok-abc" });
    const bad = await mockProvider.issueBillingKey({ customerKey: "bo_x", authKey: "fail-abc" });
    const input = { customerKey: "bo_x", amount: 9900, orderId: "o1", orderName: "n" };
    expect(await mockProvider.charge({ ...input, billingKey: ok.billingKey })).toEqual({ ok: true, paymentId: "mock_pay_o1" });
    expect(await mockProvider.charge({ ...input, billingKey: bad.billingKey })).toMatchObject({ ok: false, code: "CARD_LIMIT_EXCEEDED" });
    await expect(mockProvider.issueBillingKey({ customerKey: "bo_x", authKey: "evil" })).rejects.toThrow();
  });
});

describe("내보내기 CSV", () => {
  it("BOM과 한글 머리글, 쉼표·따옴표·줄바꿈을 감싼다", () => {
    const csv = toCsv("customers", [{ name: '김 "작가", 님', memo: "첫째 줄\n둘째 줄", marketing_opt_in: true, total_orders: 3, phone: null }]);
    expect(csv.startsWith("\uFEFF이름,연락처,")).toBe(true);
    expect(csv).toContain('"김 ""작가"", 님"');
    expect(csv).toContain('"첫째 줄\n둘째 줄"');
    expect(csv.split("\r\n")[1]).toMatch(/,,[\s\S]*Y,3/); // 연락처 null은 빈칸, true는 Y
  });

  it("수식으로 읽히는 시작 글자는 막되 음수 숫자는 그대로 둔다", () => {
    const csv = toCsv("books", [{ title: "=HYPERLINK(\"x\")", memo: "+1 메모", on_hand_qty: -2 }]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain("'+1 메모");
    expect(csv).toMatch(/,-2,/);
  });

  it("일곱 종류 모두 파일 이름과 열이 있고 ZIP으로 묶인다", () => {
    const kinds = Object.keys(EXPORT_FILES) as ExportKind[];
    expect(kinds).toHaveLength(7);
    const zip = unzipSync(zipSync(Object.fromEntries(kinds.map((k) => [EXPORT_FILES[k].file, strToU8(toCsv(k, []))]))));
    expect(Object.keys(zip).sort()).toEqual(kinds.map((k) => EXPORT_FILES[k].file).sort());
    expect(strFromU8(zip["도서.csv"])).toContain("도서코드");
  });
});

describe("결제 상태 문구", () => {
  const now = new Date("2026-12-10T03:00:00Z").getTime();
  it("남은 유예 일수는 올림, 지나면 0", () => {
    expect(daysLeft("2026-12-24T03:00:00Z", now)).toBe(14);
    expect(daysLeft("2026-12-10T04:00:00Z", now)).toBe(1);
    expect(daysLeft("2026-12-09T00:00:00Z", now)).toBe(0);
    expect(daysLeft(null, now)).toBeNull();
    expect(pastDueText("2026-12-13T03:00:00Z", now)).toBe("결제에 실패했어요. 3일 안에 결제 수단을 바꿔 주세요.");
  });
  it("한 달 뒤는 말일에 맞춘다", () => {
    expect(addMonth(new Date("2026-01-31T00:00:00Z")).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addMonth(new Date("2026-12-15T00:00:00Z")).toISOString().slice(0, 10)).toBe("2027-01-15");
  });
});

describe("사업자 정보", () => {
  it("사업자등록번호는 체크 숫자까지 맞아야 한다", async () => {
    const { isValidBusinessNo, formatBusinessNo } = await import("./business");
    expect(isValidBusinessNo("1234567891")).toBe(true);
    expect(isValidBusinessNo("220-81-62517")).toBe(true); // 하이픈은 허용
    expect(isValidBusinessNo("1234567890")).toBe(false); // 체크 숫자 틀림
    expect(isValidBusinessNo("123456789")).toBe(false);
    expect(isValidBusinessNo("12345678911")).toBe(false);
    expect(isValidBusinessNo("12a4567891")).toBe(false);
    expect(isValidBusinessNo("")).toBe(false);
    expect(formatBusinessNo("2208162517")).toBe("220-81-62517");
    expect(formatBusinessNo("abc")).toBe("abc");
  });

  it("입력은 공백을 정리하고 항목마다 안내 문구를 준다", async () => {
    const { businessInfoSchema } = await import("./business");
    const ok = businessInfoSchema.parse({ businessNo: " 123-45-67891 ", businessName: " 오후책방 ", representativeName: " 김대표 " });
    expect(ok).toEqual({ businessNo: "123-45-67891", businessName: "오후책방", representativeName: "김대표" });
    const bad = businessInfoSchema.safeParse({ businessNo: "123", businessName: "", representativeName: "" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => i.message)).toEqual([
      "사업자등록번호가 올바르지 않아요. 번호를 다시 확인해 주세요.", "상호를 입력해 주세요.", "대표자 이름을 입력해 주세요.",
    ]);
    expect(businessInfoSchema.safeParse({ businessNo: "1234567891", businessName: "가".repeat(101), representativeName: "x" }).success).toBe(false);
  });
});
