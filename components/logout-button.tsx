import { logout } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";

export function LogoutButton({ next, label = "로그아웃" }: { next?: string; label?: string }) {
  return (
    <form action={logout}>
      {next && <input type="hidden" name="next" value={next} />}
      <Button type="submit" variant="outline" className="min-h-11 w-full">
        {label}
      </Button>
    </form>
  );
}
