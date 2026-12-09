// 예스24·서점 데이터를 화면 타입으로 옮긴다. 객체를 펼치지 않고 필드를 하나씩 적어, 모르는 값이 새지 않게 한다.
import { yes24CoverUrl, yes24ProductUrl, type Yes24Book } from "@/lib/yes24/types";
import type { MemberBook, StoreBook, StoreBookRecord, VisitorBook } from "./types";

export function toVisitorBook(book: Yes24Book): VisitorBook {
  return {
    key: book.goodsNo,
    isbn13: book.isbn13,
    title: book.title,
    subtitle: book.subtitle ?? null,
    rating: book.rating ?? null,
    introduction: book.introduction ?? null,
    toc: book.toc ?? null,
    author: book.author,
    publisher: book.publisher,
    publishDate: book.publishDate,
    listPrice: book.listPrice,
    coverUrl: yes24CoverUrl(book.goodsNo),
    yes24Url: yes24ProductUrl(book.goodsNo),
  };
}

function toStoreBook(r: StoreBookRecord): StoreBook {
  return {
    id: r.id,
    bookCode: r.bookCode,
    variantLabel: r.variantLabel,
    price: r.price,
    onHand: r.onHand,
    reserved: r.reserved,
    available: r.available,
    safetyStock: r.safetyStock,
    tags: r.tags,
    memo: r.memo,
  };
}

const byCode = (a: StoreBook, b: StoreBook) => a.bookCode.localeCompare(b.bookCode);

/** 예스24 결과에 같은 ISBN의 서점 도서를 붙인다 */
export function withStoreBooks(books: Yes24Book[], records: StoreBookRecord[]): MemberBook[] {
  return books.map((book) => ({
    ...toVisitorBook(book),
    storeBooks: records.filter((r) => book.isbn13 !== null && r.isbn13 === book.isbn13).map(toStoreBook).sort(byCode),
    storeOnly: false,
  }));
}

/** 서점 도서만으로 목록을 만든다. 같은 ISBN은 한 줄로 묶고, ISBN이 없으면 각각 한 줄. */
export function fromStoreBooks(records: StoreBookRecord[]): MemberBook[] {
  const groups = new Map<string, StoreBookRecord[]>();
  for (const record of [...records].sort(byCode)) {
    const key = record.isbn13 ?? record.id;
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return [...groups].map(([key, group]) => {
    const first = group[0];
    const goodsNo = group.find((r) => r.goodsNo)?.goodsNo ?? null;
    return {
      key: `store-${key}`,
      isbn13: first.isbn13,
      title: first.title,
      author: first.author ?? "",
      publisher: first.publisher ?? "",
      publishDate: null,
      listPrice: first.listPrice,
      coverUrl: goodsNo ? yes24CoverUrl(goodsNo) : null,
      yes24Url: goodsNo ? yes24ProductUrl(goodsNo) : null,
      storeBooks: group.map(toStoreBook),
      storeOnly: true,
    };
  });
}
