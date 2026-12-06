import { LogoutButton } from "@/components/logout-button";
import type { Storefront } from "@/lib/store/storefront";

/** L-05 준비 중 (정지·해지 서점) */
export function ClosedStore({ store, mine }: Storefront) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-4 text-center">
      <h1 className="text-xl font-bold">{store.name}</h1>
      <p>{mine?.status === "suspended" ? "이용이 정지된 서점입니다." : "지금은 이용할 수 없는 서점이에요."}</p>
      {mine?.status === "closed" && mine.role === "owner" && (
        <p className="text-sm">
          해지한 뒤 90일 동안은 데이터를 내려받을 수 있어요.{" "}
          <a href={`/s/${mine.slug}/settings/export/download`} className="inline-flex min-h-11 items-center font-semibold underline">ZIP 파일 내려받기</a>
        </p>
      )}
      {mine && <LogoutButton />}
    </main>
  );
}
