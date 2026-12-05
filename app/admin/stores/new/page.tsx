// A-03 파일럿 서점 생성 (F-JOIN-02)
import { PilotStoreForm } from "@/components/admin/forms";
import { PageTitle } from "@/components/backoffice/pages";
import { requireAdmin } from "@/lib/admin/guard";

export default async function NewPilotStorePage() {
  await requireAdmin();
  return (
    <div className="flex flex-col gap-3">
      <PageTitle>파일럿 서점 생성</PageTitle>
      <PilotStoreForm />
    </div>
  );
}
