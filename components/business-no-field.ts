import type { ChangeEvent } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { typeBusinessNo } from "@/lib/billing/business";

/** register 결과를 감싸, 입력하는 동안 000-00-00000 모양으로 바꾼다. 커서는 앞 숫자 개수를 기준으로 지킨다. */
export function businessNoField<T extends UseFormRegisterReturn>(field: T) {
  return {
    ...field,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const input = e.target;
      const next = typeBusinessNo(input.value);
      if (next !== input.value) {
        const digits = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/\D/g, "").length;
        input.value = next;
        const caret = digits ? (new RegExp(`^(?:\\D*\\d){${digits}}`).exec(next)?.[0].length ?? next.length) : 0;
        input.setSelectionRange(caret, caret);
      }
      return field.onChange(e);
    },
  };
}
