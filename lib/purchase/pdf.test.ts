import { describe, expect, it } from "vitest";
import { buildPurchaseOrderPdf, formatBusinessNo, type PoDocument } from "./pdf";

const po = (count: number): PoDocument => ({
  poNo: "OB-PO-261214-001",
  orderedAt: "2026-12-14",
  expectedAt: null,
  memo: "빠른 출고 부탁드려요.",
  author: "직원",
  supplier: { name: "한빛총판", contact: "김담당", phone: null, fax: "02-000-0000", partnerCode: null },
  store: {
    name: "서점", address: null, phone: null, fax: null, businessName: "상호", businessNo: "1234567891",
    representativeName: "대표", businessType: "소매업", businessItem: "서적",
  },
  items: Array.from({ length: count }, (_, i) => ({
    isbn: "9790000000001", title: `도서 ${i + 1}`, listPrice: i ? 10000 : null, qty: 2, memo: null,
  })),
});

const pages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length;

describe("발주서 PDF", () => {
  it("한 쪽짜리 PDF에 한글 글꼴을 넣는다", async () => {
    const pdf = await buildPurchaseOrderPdf(po(3));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("Pretendard");
    expect(pages(pdf)).toBe(1);
  });

  it("품목이 많으면 여러 쪽", async () => {
    expect(pages(await buildPurchaseOrderPdf(po(80)))).toBeGreaterThan(1);
  });

  it("사업자등록번호 표기", () => {
    expect(formatBusinessNo("1234567891")).toBe("123-45-67891");
  });
});
