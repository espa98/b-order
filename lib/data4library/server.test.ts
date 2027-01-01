import { expect, test, vi } from "vitest";
import { findLibraries } from "./server";

const state = vi.hoisted(() => ({ member: false, limits: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/store/context", () => ({ getStoreContext: async () => (state.member ? { role: "staff" } : null) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: { p_limit?: number }) => {
      if (name === "take_external_call") state.limits.push(args);
      return { data: false, error: null };
    },
    from: () => ({ insert: async () => ({ error: null }) }),
  }),
}));

test("방문자는 하루 한도의 70%까지, 서점 멤버는 전부 쓸 수 있다", async () => {
  vi.stubEnv("DATA4LIBRARY_API_KEY", "k");
  await expect(findLibraries("demo", "9788936434120", "11", 1)).rejects.toThrow();
  state.member = true;
  await expect(findLibraries("demo", "9788936434120", "21", 1)).rejects.toThrow();

  expect(state.limits).toEqual([
    { p_service: "library", p_limit: 21_000 },
    { p_service: "library", p_limit: 30_000 },
  ]);
});
