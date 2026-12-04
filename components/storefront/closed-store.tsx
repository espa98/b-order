import { LogoutButton } from "@/components/logout-button";
import type { Storefront } from "@/lib/store/storefront";

/** L-05 준비 중 (정지·해지 서점) */
export function ClosedStore({ store, mine }: Storefront) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-4 text-center">
      <h1 className="text-xl font-bold">{store.name}</h1>
      <p>{mine?.status === "suspended" ? "이용이 정지된 서점입니다." : "지금은 이용할 수 없는 서점이에요."}</p>
      {mine && <LogoutButton />}
    </main>
  );
}
