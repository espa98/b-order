import { formatWon } from "@/lib/format";

/** 방문자에게는 listPrice만 넘긴다. 판매가(price)는 멤버 화면에서만 전달한다 (BR-04). */
type PriceProps =
  | { viewer: "visitor"; listPrice: number | null }
  | { viewer: "member"; listPrice: number | null; price: number | null };

export function Price(props: PriceProps) {
  const { listPrice } = props;
  if (props.viewer === "visitor") {
    return <span>{listPrice === null ? "-" : formatWon(listPrice)}</span>;
  }
  if (props.price === null) {
    return (
      <span>
        {listPrice !== null && `${formatWon(listPrice)} `}
        <span className="text-xs text-muted-foreground">미등록</span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1">
      <span className="font-semibold">{formatWon(props.price)}</span>
      {listPrice !== null && listPrice !== props.price && (
        <s className="text-xs text-muted-foreground">
          <span className="sr-only">정가 </span>
          {formatWon(listPrice)}
        </s>
      )}
    </span>
  );
}
