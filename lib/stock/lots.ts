// 매입율별 재고(로트)와 입고 금액 계산. 클라이언트·서버 공용.

/** 그 매입처에서 마지막으로 입고한 단가·매입율 */
export type LastCost = { cost: number | null; rate: number | null };

/** 도서의 매입율별 재고. rate가 null이면 '매입율 미정' */
export type StockLot = { id: string; rate: number | null; qty: number };

export function formatRate(rate: number | null) {
  return rate === null ? "매입율 미정" : `${rate}%`;
}

/** 단가 = 정가 × 매입율 (원 단위 반올림). 정가나 매입율이 없으면 null */
export function unitCostOf(listPrice: number | null, rate: number | null) {
  if (listPrice === null || rate === null) return null;
  return Math.round((listPrice * rate) / 100);
}

/** 단가를 직접 고쳤을 때의 매입율 (소수 첫째 자리). 정가가 없거나 0이면 null */
export function rateOf(listPrice: number | null, unitCost: number | null) {
  if (!listPrice || unitCost === null) return null;
  return Math.round((unitCost / listPrice) * 1000) / 10;
}

/** 매입율 입력: 숫자와 소수점 한 자리까지, 0~100 */
export function parseRate(text: string): number | null | undefined {
  const value = text.trim();
  if (value === "") return null;
  if (!/^\d{1,3}(\.\d)?$/.test(value)) return undefined;
  const rate = Number(value);
  return rate <= 100 ? rate : undefined;
}

/** 판매할 때 고를 로트가 있는지: 수량이 0이 아닌 로트가 2개 이상 (DB private.default_lot과 같은 규칙) */
export function needsLotChoice(lots: StockLot[]) {
  return lots.filter((l) => l.qty !== 0).length >= 2;
}

/** 처음 보여 줄 배분: 보유가 있는 로트부터 차례로 채우고, 모자라면 첫 로트에 더한다(음수 허용) */
export function defaultAllocation(lots: StockLot[], need: number): Record<string, number> {
  const result: Record<string, number> = Object.fromEntries(lots.map((l) => [l.id, 0]));
  let left = need;
  for (const lot of lots) {
    if (left <= 0) break;
    const take = Math.min(Math.max(lot.qty, 0), left);
    result[lot.id] += take;
    left -= take;
  }
  if (left > 0 && lots.length > 0) result[lots[0].id] += left;
  return result;
}
