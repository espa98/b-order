"use server";

// CSV 도서 일괄 등록. 도서 쓰기는 DB 함수(import_books)만 부른다(규칙 2). 재고는 입고 정리 화면이 receive_stock으로 넣는다.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_IMPORT_ROWS, parseImportCsv } from "@/lib/books/import";
import { errorMessage } from "@/lib/errors";
import { requireStoreContext } from "@/lib/store/context";
import { createClient } from "@/lib/supabase/server";
import { yes24Detail } from "@/lib/yes24/server";

export type ImportStatus = "ok" | "exists" | "duplicate" | "notfound" | "noprice" | "error" | "invalid";
export type ImportPreviewRow = {
  line: number;
  isbn13: string | null;
  qty: number;
  status: ImportStatus;
  message: string;
  title: string;
  author: string;
  publisher: string;
  listPrice: number | null;
  goodsNo: string | null;
};

const MESSAGES: Record<Exclude<ImportStatus, "ok" | "invalid">, string> = {
  exists: "이미 서점에 등록된 ISBN이에요. 건너뛰어요.",
  duplicate: "파일에 같은 ISBN이 먼저 있어요. 건너뛰어요.",
  notfound: "예스24에서 찾지 못했어요.",
  noprice: "예스24에 정가가 없어요.",
  error: "예스24 조회에 실패했어요. 잠시 후 다시 시도해 주세요.",
};

type Wanted = { line: number; isbn13: string | null; qty: number; error?: string };

/** 줄마다 상태를 정한다. 예스24 조회는 5건씩 나눠 부른다(같은 ISBN은 10분 캐시). */
async function resolveRows(store: { id: string; slug: string }, wanted: Wanted[]): Promise<ImportPreviewRow[]> {
  const supabase = await createClient();
  const isbns = [...new Set(wanted.flatMap((w) => (w.isbn13 && !w.error ? [w.isbn13] : [])))];
  const existing = new Set<string>();
  if (isbns.length) {
    const { data, error } = await supabase.from("books").select("isbn13").eq("store_id", store.id).in("isbn13", isbns);
    if (error) throw new Error(`도서 조회 실패: ${error.message}`);
    for (const b of data) if (b.isbn13) existing.add(b.isbn13);
  }

  const seen = new Set<string>();
  const toLookup: string[] = [];
  for (const w of wanted) {
    if (!w.isbn13 || w.error || existing.has(w.isbn13) || seen.has(w.isbn13)) continue;
    seen.add(w.isbn13);
    toLookup.push(w.isbn13);
  }
  const found = new Map<string, Awaited<ReturnType<typeof yes24Detail>> | "error">();
  for (let i = 0; i < toLookup.length; i += 5) {
    await Promise.all(
      toLookup.slice(i, i + 5).map(async (isbn) => {
        try {
          found.set(isbn, await yes24Detail(store.slug, isbn));
        } catch (error) {
          console.error("예스24 일괄 등록 조회 실패", error);
          found.set(isbn, "error");
        }
      }),
    );
  }

  const used = new Set<string>();
  return wanted.map((w): ImportPreviewRow => {
    const base = { line: w.line, isbn13: w.isbn13, qty: w.qty, title: "", author: "", publisher: "", listPrice: null, goodsNo: null };
    if (w.error || !w.isbn13) return { ...base, status: "invalid", message: w.error ?? "ISBN 형식이 아니에요." };
    if (existing.has(w.isbn13)) return { ...base, status: "exists", message: MESSAGES.exists };
    if (used.has(w.isbn13)) return { ...base, status: "duplicate", message: MESSAGES.duplicate };
    used.add(w.isbn13);
    const book = found.get(w.isbn13);
    if (book === "error") return { ...base, status: "error", message: MESSAGES.error };
    if (!book) return { ...base, status: "notfound", message: MESSAGES.notfound };
    const info = { title: book.title, author: book.author, publisher: book.publisher, listPrice: book.listPrice, goodsNo: book.goodsNo };
    if (book.listPrice === null) return { ...base, ...info, status: "noprice", message: MESSAGES.noprice };
    return { ...base, ...info, status: "ok", message: "" };
  });
}

type PreviewResult = { ok: true; rows: ImportPreviewRow[] } | { ok: false; error: string };

export async function previewBookImport(slug: string, text: string): Promise<PreviewResult> {
  const { store, writable } = await requireStoreContext(slug);
  if (!writable) return { ok: false, error: "읽기 전용 상태라 저장할 수 없어요." };
  if (typeof text !== "string" || text.length > 200_000) return { ok: false, error: "파일이 너무 커요." };
  const parsed = parseImportCsv(text);
  if (parsed.error) return { ok: false, error: parsed.error };
  return { ok: true, rows: await resolveRows(store, parsed.rows) };
}

const commitSchema = z.object({
  batchId: z.uuid(),
  rows: z.array(z.object({ isbn13: z.string().regex(/^\d{13}$/), qty: z.number().int().min(0).max(100_000) })).min(1).max(MAX_IMPORT_ROWS),
});

type CommitResult = { ok: true; created: number; skipped: number } | { ok: false; error: string };

/** 화면이 보낸 제목·가격은 쓰지 않는다. ISBN과 수량만 받아 예스24에서 다시 읽는다. */
export async function commitBookImport(slug: string, values: unknown): Promise<CommitResult> {
  const { store } = await requireStoreContext(slug);
  const parsed = commitSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: "입력값을 확인해 주세요." };
  const rows = (await resolveRows(store, parsed.data.rows.map((r, i) => ({ line: i + 1, ...r })))).filter((r) => r.status === "ok");
  if (rows.length === 0) return { ok: false, error: "등록할 도서가 없어요." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_books", {
    p_store: store.id,
    p_batch: parsed.data.batchId,
    p_books: rows.map((r) => ({
      isbn13: r.isbn13, yes24_goods_no: r.goodsNo, title: r.title, author: r.author, publisher: r.publisher, list_price: r.listPrice, qty: r.qty,
    })),
  });
  if (error) return { ok: false, error: errorMessage(error) };
  revalidatePath("/s/[slug]", "layout");
  const result = data as { created: number; skipped: string[] };
  return { ok: true, created: result.created, skipped: result.skipped.length };
}
