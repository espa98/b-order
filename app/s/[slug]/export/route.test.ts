import { unzipSync, strFromU8 } from "fflate";
import { expect, test, vi } from "vitest";
import { GET } from "./route";

// 실제 API처럼: 여러 행을 돌려주는 함수는 한 번에 1,000행까지만(supabase max_rows), 값 하나(jsonb)는 그대로
const MAX_ROWS = 1000;
const books = Array.from({ length: 1500 }, (_, i) => ({ book_code: `B${String(i).padStart(6, "0")}` }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    rpc: async (name: string, args: { p_kind?: string }) => {
      const rows = args?.p_kind === "books" ? books : [];
      if (name === "my_membership") return { data: [{ slug: "demo", role: "owner", store_id: "s1" }], error: null };
      if (name === "export_store_dataset") return { data: rows.slice(0, MAX_ROWS), error: null };
      if (name === "export_store_dataset_all") return { data: rows, error: null };
      return { data: null, error: null };
    },
  }),
}));

test("도서가 1,000건을 넘어도 전부 내보낸다", async () => {
  const response = await GET(new Request("http://localhost/s/demo/export"), { params: Promise.resolve({ slug: "demo" }) });

  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const lines = strFromU8(files["도서.csv"]).trim().split("\r\n");
  expect(lines).toHaveLength(1 + books.length);
});
