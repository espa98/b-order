import type * as React from "react";
import { Input } from "@/components/ui/input";

/** label + 입력 + 필드 아래 오류. React Hook Form의 register 결과를 그대로 펼쳐 넣는다. */
export function FormField({
  label,
  error,
  ...props
}: React.ComponentProps<"input"> & { label: string; error?: string; name: string }) {
  const id = `field-${props.name}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} {...props} />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormMessage({ error, message }: { error?: string; message?: string }) {
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (message) return <p role="status" className="text-sm">{message}</p>;
  return null;
}
