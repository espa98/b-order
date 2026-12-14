// F-BOOK-12 발주서 PDF. 흑백 팩스로 읽을 수 있게: 배경색 없음, 검은 선, 본문 10pt.
import path from "node:path";
import PDFDocument from "pdfkit";

export type PoDocument = {
  poNo: string;
  orderedAt: string;
  expectedAt: string | null;
  memo: string | null;
  author: string;
  supplier: { name: string; contact: string | null; phone: string | null; fax: string | null; partnerCode: string | null };
  store: {
    name: string; address: string | null; phone: string | null; fax: string | null;
    businessName: string | null; businessNo: string | null;
    representativeName: string | null; businessType: string | null; businessItem: string | null;
  };
  items: { isbn: string | null; title: string; listPrice: number | null; qty: number; memo: string | null }[];
};

const FONT_DIR = "node_modules/pretendard/dist/public/static/alternative";
const font = (weight: "Regular" | "Bold") => path.join(process.cwd(), FONT_DIR, `Pretendard-${weight}.ttf`);

const MARGIN = 40;
const PAD = 4;
const SIZE = 10;
// 합계 515pt = A4 너비 595 − 여백 80
const COLUMNS = [
  { head: "번호", width: 30, align: "center" },
  { head: "ISBN", width: 86, align: "left" },
  { head: "도서명", width: 193, align: "left" },
  { head: "정가", width: 56, align: "right" },
  { head: "발주수량", width: 46, align: "right" },
  { head: "메모", width: 104, align: "left" },
] as const;
const WIDTH = COLUMNS.reduce((sum, c) => sum + c.width, 0);

const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
export const formatBusinessNo = (value: string) => value.replace(/^(\d{3})(\d{2})(\d{5})$/, "$1-$2-$3");

export function buildPurchaseOrderPdf(po: PoDocument): Promise<Buffer> {
  // 여백은 직접 관리한다: pdfkit의 자동 쪽 넘김이 표를 끊지 않게 아래 여백을 0으로 둔다
  const doc = new PDFDocument({
    size: "A4", margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 0 }, bufferPages: true, font: font("Regular"),
    info: { Title: `발주서 ${po.poNo}` },
  });
  doc.registerFont("regular", font("Regular")).registerFont("bold", font("Bold"));
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const limit = doc.page.height - MARGIN - 24;
  let y = MARGIN;

  const text = (value: string, x: number, top: number, width: number, options: PDFKit.Mixins.TextOptions = {}) =>
    doc.text(value, x, top, { width, ...options });

  doc.font("bold").fontSize(22);
  text("발 주 서", MARGIN, y, WIDTH, { align: "center" });
  y += 36;
  doc.font("regular").fontSize(SIZE);
  const heading = [`발주번호 ${po.poNo}`, `발주일 ${po.orderedAt}`, po.expectedAt ? `입고 희망일 ${po.expectedAt}` : ""];
  text(heading.filter(Boolean).join("     "), MARGIN, y, WIDTH);
  y += 22;

  // 받는 곳 · 보내는 곳
  const boxes: [string, [string, string | null][]][] = [
    ["받는 곳", [
      ["매입처", po.supplier.name], ["담당자", po.supplier.contact], ["팩스", po.supplier.fax],
      ["전화", po.supplier.phone], ["거래처 코드", po.supplier.partnerCode],
    ]],
    ["보내는 곳", [
      ["서점", po.store.name],
      ["상호", po.store.businessName],
      ["사업자번호", po.store.businessNo && formatBusinessNo(po.store.businessNo)],
      ["대표자", po.store.representativeName], ["업태", po.store.businessType], ["종목", po.store.businessItem],
      ["주소", po.store.address], ["전화", po.store.phone], ["팩스", po.store.fax], ["작성자", po.author],
    ]],
  ];
  const half = (WIDTH - 10) / 2;
  const valueWidth = half - PAD * 2 - 64;
  const boxHeight = Math.max(...boxes.map(([title, rows], index) => {
    const x = MARGIN + index * (half + 10);
    let top = y + PAD + 2;
    doc.font("bold");
    text(title, x + PAD, top, half - PAD * 2);
    top += 16;
    doc.font("regular");
    for (const [label, value] of rows) {
      if (!value) continue;
      text(label, x + PAD, top, 62);
      text(value, x + PAD + 64, top, valueWidth);
      top += Math.max(doc.heightOfString(value, { width: valueWidth }), 12) + 2;
    }
    return top - y + PAD;
  }));
  doc.lineWidth(0.8);
  doc.rect(MARGIN, y, half, boxHeight).rect(MARGIN + half + 10, y, half, boxHeight).stroke();
  y += boxHeight + 12;

  function row(cells: readonly string[], head = false) {
    doc.font(head ? "bold" : "regular").fontSize(SIZE);
    const height = Math.max(...cells.map((value, i) => doc.heightOfString(value || " ", { width: COLUMNS[i].width - PAD * 2 }))) + PAD * 2;
    if (y + height > limit) {
      doc.addPage();
      y = MARGIN;
      doc.font("bold");
      text(`발주서 ${po.poNo} · ${po.supplier.name}`, MARGIN, y, WIDTH);
      y += 20;
      if (!head) row(COLUMNS.map((c) => c.head), true);
      doc.font(head ? "bold" : "regular");
    }
    let x = MARGIN;
    cells.forEach((value, i) => {
      const column = COLUMNS[i];
      doc.rect(x, y, column.width, height).stroke();
      text(value, x + PAD, y + PAD, column.width - PAD * 2, { align: head ? "center" : column.align });
      x += column.width;
    });
    y += height;
  }

  row(COLUMNS.map((c) => c.head), true);
  po.items.forEach((item, i) => row([
    String(i + 1), item.isbn ?? "-", item.title, item.listPrice === null ? "-" : won(item.listPrice),
    item.qty.toLocaleString("ko-KR"), item.memo ?? "",
  ]));

  const quantity = po.items.reduce((sum, i) => sum + i.qty, 0);
  const amount = po.items.reduce((sum, i) => sum + i.qty * (i.listPrice ?? 0), 0);
  const unknown = po.items.some((i) => i.listPrice === null) ? " (정가 없는 도서 제외)" : "";
  const summary = `품목 ${po.items.length}종 · 수량 ${quantity.toLocaleString("ko-KR")}권 · 정가 합계 ${won(amount)}${unknown}`;
  const memo = po.memo ? `요청 메모: ${po.memo}` : "";
  doc.font("regular").fontSize(SIZE);
  if (y + 28 + (memo ? doc.heightOfString(memo, { width: WIDTH }) + 8 : 0) > limit) {
    doc.addPage();
    y = MARGIN;
  }
  y += 8;
  doc.font("bold");
  text(summary, MARGIN, y, WIDTH, { align: "right" });
  y += 20;
  if (memo) {
    doc.font("regular");
    text(memo, MARGIN, y, WIDTH);
  }

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.font("regular").fontSize(SIZE);
    text(`${po.poNo} · ${po.supplier.name}     ${i + 1}/${count}`, MARGIN, doc.page.height - MARGIN, WIDTH, { align: "center", lineBreak: false });
  }
  doc.end();
  return result;
}
