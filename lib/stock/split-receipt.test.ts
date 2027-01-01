import { expect, test } from "vitest";
import { invoiceProblem, sendReceipts, splitReceipt } from "./split-receipt";

const items = (n: number) => Array.from({ length: n }, (_, i) => i);

test("200건 이하면 명세서 번호 그대로 전표 하나", () => {
  expect(splitReceipt(items(200), "A-1")).toEqual([{ invoiceNo: "A-1", items: items(200) }]);
});

test("200건이 넘으면 200건씩 나누고 명세서 번호에 순번을 붙인다", () => {
  const receipts = splitReceipt(items(450), "A-1");

  expect(receipts.map((r) => [r.invoiceNo, r.items.length])).toEqual([["A-1-1", 200], ["A-1-2", 200], ["A-1-3", 50]]);
  expect(receipts.flatMap((r) => r.items)).toEqual(items(450));
});

test("중간에 실패해 다시 저장하면 이미 저장한 전표 다음 순번부터 붙인다", () => {
  expect(splitReceipt(items(50), "A-1", 2).map((r) => r.invoiceNo)).toEqual(["A-1-3"]);
});

test("매입처별로 나눈 전표를 차례로 보낸다", async () => {
  const sent: [string, string, number][] = [];

  const result = await sendReceipts(
    [{ supplierId: "s1", invoiceNo: "A", items: items(250) }, { supplierId: "s2", invoiceNo: "B", items: items(1) }],
    new Map(),
    async (receipt) => { sent.push([receipt.supplierId, receipt.invoiceNo, receipt.items.length]); return { ok: true }; },
  );

  expect(sent).toEqual([["s1", "A-1", 200], ["s1", "A-2", 50], ["s2", "B", 1]]);
  expect(result.failed).toBeNull();
});

test("실패하면 멈추고, 다시 보낼 때는 저장한 전표 다음 순번을 쓴다", async () => {
  const saved = new Map<string, number>();
  const sent: string[] = [];
  const group = (n: number) => [{ supplierId: "s1", invoiceNo: "A", items: items(n) }];

  const first = await sendReceipts(group(450), saved, async (receipt) => {
    sent.push(receipt.invoiceNo);
    return receipt.invoiceNo === "A-2" ? { ok: false, error: "실패" } : { ok: true };
  });
  await sendReceipts(group(250), saved, async (receipt) => { sent.push(receipt.invoiceNo); return { ok: true }; });

  expect(first.failed).toEqual({ supplierId: "s1", error: "실패" });
  expect(sent).toEqual(["A-1", "A-2", "A-2", "A-3"]);
});

test("순번을 붙인 명세서 번호가 50자를 넘으면 미리 알린다", () => {
  expect(invoiceProblem("A".repeat(50), 200)).toBeNull();
  expect(invoiceProblem("A".repeat(49), 201)).toBe("전표를 나누면 번호 뒤에 순번이 붙어요. 48자까지 넣어 주세요.");
});
