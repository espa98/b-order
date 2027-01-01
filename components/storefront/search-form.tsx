import { SearchScanButton } from "@/components/scan/search-scan-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_QUERY_LENGTH } from "@/lib/books/query";

/** 버튼·Enter로만 검색한다(GET). 바코드 스캐너의 "13자리 + Enter"도 그대로 제출된다. */
export function SearchForm({
  base,
  member,
  query = "",
  storeOnly = false,
}: {
  base: string;
  member: boolean;
  query?: string;
  storeOnly?: boolean;
}) {
  return (
    <form action={`${base}/search`} role="search" className="flex flex-col gap-1">
      <div className="flex gap-2">
        <label htmlFor="book-search" className="sr-only">도서 검색</label>
        <Input
          key={query}
          id="book-search"
          name="q"
          type="search"
          required
          maxLength={MAX_QUERY_LENGTH}
          defaultValue={query}
          placeholder={member ? "제목·저자·출판사·ISBN·도서 코드" : "제목·저자·출판사·ISBN"}
        />
        {member && <SearchScanButton inputId="book-search" />}
        <Button type="submit" className="min-h-11 shrink-0 px-5">검색</Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Button type="submit" variant="outline" formAction={`${base}/ai-search`} formNoValidate className="min-h-11 w-56 max-w-full">
          ✨ AI로 찾기
        </Button>
        {member && (
          <label className="flex min-h-11 w-fit items-center gap-2 text-sm font-bold">
            <input type="checkbox" name="store" value="1" defaultChecked={storeOnly} className="size-5" />
            매장에 있는 책만
          </label>
        )}
      </div>
    </form>
  );
}
