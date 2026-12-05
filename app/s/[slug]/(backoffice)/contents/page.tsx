// N-01 콘텐츠 목록
import Link from "next/link";
import { PageTitle } from "@/components/backoffice/pages";
import { EmptyState } from "@/components/empty-state";
import { Field, formatDay, linkClass, selectClass, Table } from "@/components/inventory/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHANNELS, type ContentChannel } from "@/lib/contents/labels";
import { listMembers } from "@/lib/orders/queries";
import { likeValue, unwrap } from "@/lib/stock/queries";
import { requireStoreContext } from "@/lib/store/context";
import { memberNames } from "@/lib/store/member-names";
import { createClient } from "@/lib/supabase/server";

export default async function ContentsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; channel?: string; author?: string }>;
}) {
  const { store, writable } = await requireStoreContext((await params).slug);
  const { q = "", channel = "", author = "" } = await searchParams;
  const base = `/s/${store.slug}/contents`;
  const members = await listMembers(store.id);
  const names = await memberNames(store.id);
  const supabase = await createClient();

  let request = supabase.from("contents")
    .select("id, channel, body, updated_at, author_id, books!inner(book_code, title)")
    .eq("store_id", store.id);
  const text = q.trim().slice(0, 100);
  if (text) request = request.ilike("books.title", likeValue(text).slice(1, -1));
  if (channel in CHANNELS) request = request.eq("channel", channel as ContentChannel);
  if (members.some((m) => m.id === author)) request = request.eq("author_id", author);
  const contents = unwrap(await request.order("updated_at", { ascending: false }).limit(100));
  const newButton = writable && <Button asChild className="min-h-11"><Link href={`${base}/new`}>+ 새 콘텐츠</Link></Button>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle>콘텐츠 목록</PageTitle>
        {newButton}
      </div>
      <form action={base} role="search" className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
        <Field label="도서 제목" htmlFor="c-q"><Input key={text} id="c-q" name="q" type="search" defaultValue={text} /></Field>
        <Field label="채널" htmlFor="c-channel">
          <select key={channel} id="c-channel" name="channel" defaultValue={channel} className={selectClass}>
            <option value="">전체</option>
            {Object.entries(CHANNELS).map(([v, c]) => <option key={v} value={v}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="작성자" htmlFor="c-author">
          <select key={author} id="c-author" name="author" defaultValue={author} className={selectClass}>
            <option value="">전체</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <Button type="submit" variant="outline" className="min-h-11">조회</Button>
      </form>
      {contents.length === 0 ? (
        <EmptyState message={text || channel || author ? "조건에 맞는 콘텐츠가 없어요" : "아직 콘텐츠가 없어요"} action={newButton} />
      ) : (
        <Table label="콘텐츠 목록" head={["도서", "채널", "첫 줄", "작성자", "수정일"]}>
          {contents.map((c) => (
            <tr key={c.id}>
              <td><Link href={`${base}/${c.id}`} className={linkClass}>{c.books.title} ({c.books.book_code})</Link></td>
              <td>{CHANNELS[c.channel].label}</td>
              <td className="max-w-64 truncate">{c.body.split("\n")[0]}</td>
              <td>{names.get(c.author_id) ?? "-"}</td>
              <td>{formatDay(c.updated_at)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
