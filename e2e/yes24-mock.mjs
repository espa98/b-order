// 테스트용 예스24 목 서버. 앱은 YES24_BASE_URL로 여기를 부른다(playwright.config.ts).
import { createServer } from "node:http";

const book = (itemId, isbn13, title, author, publisher, shopPrice) => ({
  itemId, isbn13, title, author, publisher, shopPrice,
  salePrice: 12345, // 예스24 판매가: 화면에 나오면 안 된다
  publishDate: "20260102",
});
const books = [
  book(900001, "9791100000011", "오후의 서점", "김하루", "마음출판사", 15000),
  book(900009, "9791100000998", "서점에 없는 책", "남미등", "먼출판사", 22000),
];
const list = (items) => ({ items, totalCount: items.length, currentPage: 1, pageSize: 20 });

createServer((request, response) => {
  const url = new URL(request.url, "http://localhost");
  const send = (status, body) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  };
  if (url.pathname === "/health") return send(200, { ok: true });
  if (request.headers["x-api-key"] !== "e2e-mock-key") return send(401, { success: false, errorCode: "AUTH_002", data: null });

  const query = url.searchParams.get("query") ?? "";
  const ok = (data) => send(200, { success: true, errorCode: null, data });
  const notFound = (errorCode) => send(404, { success: false, errorCode, data: null });

  if (url.pathname === "/v1/goods/itemList") {
    if (query === "장애") return send(500, { success: false, errorCode: "INTERNAL_ERROR", data: null });
    const found = books.filter((b) => b.title.includes(query));
    return found.length ? ok(list(found)) : notFound("SEARCH_001");
  }
  if (url.pathname === "/v1/goods/itemDetail") {
    const found = books.filter((b) => b.isbn13 === query);
    return found.length ? ok(list(found)) : notFound("GOODS_002");
  }
  if (url.pathname === "/v1/category/list") {
    const category = (categoryId, categoryName, categoryFullPath) => ({ categoryId, categoryName, categoryFullPath });
    return ok({
      data: [category("001", "국내도서", "국내도서"), category("001001046", "소설", "국내도서>소설")],
    });
  }
  if (url.pathname.startsWith("/v1/category/")) return ok(list(books));
  return notFound("NOT_FOUND");
}).listen(4524, "127.0.0.1");
