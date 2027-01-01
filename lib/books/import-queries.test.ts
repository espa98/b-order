import { beforeEach, expect, test, vi } from "vitest";
import { pendingImportBooks } from "./import-queries";

vi.mock("server-only", () => ({}));

// PostgREST처럼 한 번에 최대 1,000행만 돌려주는 가짜 books 조회
let table: { id: string }[] = [];
const filters: unknown[][] = [];
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      let from = 0, to = 999;
      const query = {
        select: () => query, eq: () => query, not: () => query, order: () => query, limit: () => query,
        is: (...args: unknown[]) => { filters.push(args); return query; },
        range: (a: number, b: number) => { from = a; to = b; return query; },
        then: (done: (result: unknown) => unknown) =>
          done({ data: table.slice(from, Math.min(to + 1, from + 1000)).map((row) => ({ ...row, receipt_items: [] })), error: null }),
      };
      return query;
    },
  }),
}));

const pending = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));

beforeEach(() => { filters.length = 0; });

test("입고 정리 대기 도서가 1,000권이 넘어도 모두 가져온다", async () => {
  table = pending(2500);

  expect(await pendingImportBooks("store")).toHaveLength(2500);
});

test("이미 입고한 도서는 DB에서 걸러서 읽는다", async () => {
  table = pending(1);

  await pendingImportBooks("store");

  expect(filters).toContainEqual(["receipt_items", null]);
});
