"use client";

// 상단 빠른 검색: 주문번호·도서 코드·ISBN·연락처 뒤 4자리 → 해당 화면
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { quickSearch } from "@/app/actions/orders";
import { useToast } from "@/components/toast";
import { Input } from "@/components/ui/input";

export function QuickSearch({ slug, className }: { slug: string; className?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [text, setText] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    start(async () => {
      const path = await quickSearch(slug, text);
      if (!path) return toast("error", "찾는 항목이 없어요.");
      setText("");
      router.push(path);
    });
  }

  return (
    <form role="search" onSubmit={submit} className={className}>
      <label htmlFor="quick-search" className="sr-only">도서·주문·고객 빠른 검색</label>
      <Search aria-hidden className="absolute top-3.5 left-3 size-4 text-muted-foreground" />
      <Input
        id="quick-search"
        value={text}
        maxLength={100}
        autoComplete="off"
        aria-busy={pending}
        placeholder="주문번호·도서 코드·ISBN·연락처 뒤 4자리"
        className="pl-9"
        onChange={(e) => setText(e.target.value)}
      />
    </form>
  );
}
