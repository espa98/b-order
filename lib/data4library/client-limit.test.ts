import { expect, test, vi } from "vitest";
import { createData4LibraryClient, Data4LibraryError } from "./client";

test("하루 한도를 넘으면 요청을 보내지 않고 정보나루 오류로 알린다", async () => {
  const fetchImpl = vi.fn<typeof fetch>();
  const client = createData4LibraryClient({ apiKey: "k", fetchImpl, allow: async () => false });

  await expect(client.bookLoanInfo("9788936434120")).rejects.toThrow(Data4LibraryError);
  expect(fetchImpl).not.toHaveBeenCalled();
});
