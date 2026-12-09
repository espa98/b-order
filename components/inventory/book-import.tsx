"use client";

// K-11 CSV로 도서 등록: 파일 선택 → 미리보기 → 등록. 재고는 다음 화면(입고 정리)에서 넣는다.
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { commitBookImport, previewBookImport, type ImportPreviewRow } from "@/app/actions/book-import";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { decodeCsv, IMPORT_TEMPLATE } from "@/lib/books/import";
import { formatWon } from "@/lib/format";
import { Table } from "./ui";

const STATUS_LABEL: Record<ImportPreviewRow["status"], string> = {
  ok: "등록", exists: "건너뜀", duplicate: "건너뜀", notfound: "오류", noprice: "오류", error: "오류", invalid: "오류",
};

export function BookImport({ slug }: { slug: string }) {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = useState<ImportPreviewRow[]>();
  const [fileError, setFileError] = useState("");
  const [pending, start] = useTransition();
  const batchId = useRef(crypto.randomUUID());
  const input = useRef<HTMLInputElement>(null);

  const ok = rows?.filter((r) => r.status === "ok") ?? [];
  const base = `/s/${slug}`;

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "도서등록_양식.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setRows(undefined);
    setFileError("");
    batchId.current = crypto.randomUUID();
    if (!file) return;
    if (file.size > 200_000) return setFileError("파일이 너무 커요. 200건 이하로 나눠 올려 주세요.");
    start(async () => {
      const text = decodeCsv(await file.arrayBuffer());
      const result = await previewBookImport(slug, text);
      if (!result.ok) return setFileError(result.error);
      setRows(result.rows);
    });
  }

  function register() {
    start(async () => {
      const result = await commitBookImport(slug, {
        batchId: batchId.current,
        rows: ok.map((r) => ({ isbn13: r.isbn13, qty: r.qty })),
      });
      if (!result.ok) return toast("error", result.error);
      toast("success", `${result.created}권을 등록했어요. 이어서 입고를 정리해 주세요.`);
      router.push(`${base}/books/import/settle`);
    });
  }

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <div className="flex flex-col gap-2 text-sm">
        <p className="break-keep">ISBN 목록 파일(CSV)로 도서를 한꺼번에 등록해요. 제목·저자·출판사·정가는 예스24에서 가져오고, 판매가는 정가로 등록돼요.</p>
        <p className="break-keep text-muted-foreground">열은 ISBN(필수)과 재고수량(선택)이에요. 재고수량은 다음 화면(입고 정리)의 수량 기본값이고, 매입처·매입율을 넣고 저장해야 재고가 들어가요. 한 번에 200건까지, 엑셀은 &quot;CSV UTF-8&quot;로 저장해 주세요.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={downloadTemplate}>양식 내려받기</Button>
          <label htmlFor="import-file" className="sr-only">CSV 파일</label>
          <input ref={input} id="import-file" type="file" accept=".csv,text/csv" onChange={choose} disabled={pending}
            className="min-h-11 min-w-0 max-w-full text-base file:mr-3 file:min-h-11 file:rounded-lg file:border file:bg-card file:px-4" />
        </div>
      </div>

      {pending && !rows && <p role="status">파일을 확인하는 중…</p>}
      {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}

      {rows && (
        <>
          <p role="status" className="text-sm">
            등록 {ok.length}건 · 건너뜀 {rows.filter((r) => r.status === "exists" || r.status === "duplicate").length}건 ·
            오류 {rows.filter((r) => ["notfound", "noprice", "error", "invalid"].includes(r.status)).length}건
          </p>
          <Table label="등록 미리보기" head={["줄", "ISBN", "제목", "저자", "정가", "재고수량", "결과"]}>
            {rows.map((r) => (
              <tr key={r.line} className={r.status === "ok" ? undefined : "text-muted-foreground"}>
                <td>{r.line}</td>
                <td>{r.isbn13 ?? "-"}</td>
                <td className="max-w-64 truncate">{r.title || "-"}</td>
                <td className="max-w-40 truncate">{r.author || "-"}</td>
                <td className="text-right">{r.listPrice === null ? "-" : formatWon(r.listPrice)}</td>
                <td className="text-right">{r.qty || "-"}</td>
                <td className={r.status === "ok" ? undefined : r.status === "exists" || r.status === "duplicate" ? undefined : "text-destructive"}>
                  {STATUS_LABEL[r.status]}{r.message && ` · ${r.message}`}
                </td>
              </tr>
            ))}
          </Table>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" disabled={pending || ok.length === 0} onClick={register}>
              {ok.length}권 등록하고 입고 정리로
            </Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => { setRows(undefined); if (input.current) input.current.value = ""; }}>
              다시 고르기
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
