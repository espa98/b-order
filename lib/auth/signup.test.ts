import { describe, expect, it } from "vitest";
import { accountSchema, defaultPrefix, storeInfoSchema } from "./signup";

describe("서점 가입 입력", () => {
  it("접두어 기본값은 슬러그 앞 글자 2개", () => {
    expect(defaultPrefix("chaekbang-oneul")).toBe("CH");
    expect(defaultPrefix("3-books")).toBe("BO");
    expect(defaultPrefix("123")).toBe("OB");
    expect(defaultPrefix("")).toBe("OB");
  });

  it("동의와 비밀번호 확인이 필요하다", () => {
    const ok = { name: "대표", email: " a@b.test ", password: "12345678", passwordConfirm: "12345678", agree: true };
    expect(accountSchema.parse(ok).email).toBe("a@b.test");
    expect(accountSchema.safeParse({ ...ok, agree: false }).success).toBe(false);
    expect(accountSchema.safeParse({ ...ok, passwordConfirm: "x" }).success).toBe(false);
  });

  it("슬러그와 접두어 형식", () => {
    expect(storeInfoSchema.safeParse({ name: "책방", slug: "My-Shop", prefix: "MS" }).success).toBe(false);
    expect(storeInfoSchema.safeParse({ name: "책방", slug: "my-shop", prefix: "M" }).success).toBe(false);
  });
});
