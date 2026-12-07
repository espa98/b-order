import { requireStoreContext } from "@/lib/store/context";

type Params = { params: Promise<{ slug: string }> };

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="font-heading text-2xl font-bold">{children}</h1>;
}

/** 내용은 다음 단계에서 채우는 화면: 제목만. 대표 전용은 직원에게 E-PERM. */
export function placeholderPage(title: string, { ownerOnly = false } = {}) {
  return async function PlaceholderPage({ params }: Params) {
    const { role } = await requireStoreContext((await params).slug);
    if (ownerOnly && role !== "owner") {
      return <p role="alert">이 작업은 대표만 할 수 있어요.</p>;
    }
    return <PageTitle>{title}</PageTitle>;
  };
}
