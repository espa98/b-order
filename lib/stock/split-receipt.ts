// 입고 전표 한 장은 200건까지다(receive_stock). 넘으면 여러 장으로 나눈다.
export const RECEIPT_MAX_ITEMS = 200;

/** saved: 같은 명세서 번호로 이미 저장한 전표 수 */
export function splitReceipt<T>(items: T[], invoiceNo: string, saved = 0) {
  const count = Math.ceil(items.length / RECEIPT_MAX_ITEMS);
  return Array.from({ length: count }, (_, i) => ({
    invoiceNo: saved === 0 && count === 1 ? invoiceNo : `${invoiceNo}-${saved + i + 1}`,
    items: items.slice(i * RECEIPT_MAX_ITEMS, (i + 1) * RECEIPT_MAX_ITEMS),
  }));
}

type Group<T> = { supplierId: string; invoiceNo: string; items: T[] };

/** 전표를 차례로 보내고 첫 실패에서 멈춘다. saved에는 저장한 전표 수가 쌓인다. */
export async function sendReceipts<T>(
  groups: Group<T>[],
  saved: Map<string, number>,
  send: (receipt: Group<T>) => Promise<{ ok: true } | { ok: false; error: string }>,
) {
  for (const group of groups) {
    const key = savedKey(group.supplierId, group.invoiceNo);
    for (const receipt of splitReceipt(group.items, group.invoiceNo, saved.get(key))) {
      const result = await send({ supplierId: group.supplierId, ...receipt });
      if (!result.ok) return { failed: { supplierId: group.supplierId, error: result.error } };
      saved.set(key, (saved.get(key) ?? 0) + 1);
    }
  }
  return { failed: null };
}

export const savedKey = (supplierId: string, invoiceNo: string) => `${supplierId}\n${invoiceNo}`;

const INVOICE_MAX = 50; // receiptSchema의 명세서 번호 한도

export function invoiceProblem(invoiceNo: string, itemCount: number, saved = 0) {
  const longest = splitReceipt(Array.from({ length: itemCount }), invoiceNo, saved).at(-1)?.invoiceNo ?? invoiceNo;
  if (longest.length <= INVOICE_MAX) return null;
  return `전표를 나누면 번호 뒤에 순번이 붙어요. ${INVOICE_MAX - (longest.length - invoiceNo.length)}자까지 넣어 주세요.`;
}
