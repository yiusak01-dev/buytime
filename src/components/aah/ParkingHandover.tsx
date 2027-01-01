import { redeemPlaceText } from "@/lib/aah/malls";
import type { AahMall } from "@/lib/aah/types";

/**
 * 泊車單點樣交收：一齊去換，張單同信用卡底單唔使交俾陌生人。
 * 提要嘅人睇清楚張單係咪呢個商場、今日嘅單：有人可能求其放第二個商場嘅單。
 * 換泊車地點只會用商場官網寫明、記低咗出處嘅資料；冇就唔寫樓層。
 */
export function ParkingHandover({
  mall,
  compact = false,
  collapsible = false,
}: {
  mall?: AahMall | null;
  compact?: boolean;
  /** 收埋：淨係見標題一行，撳開先睇步驟 */
  collapsible?: boolean;
}) {
  const place = redeemPlaceText(mall);
  const title = "張單自己揸住，唔使交俾對方";
  const steps = (
    <ol className="text-[16px] space-y-2">
      {[
        `喺${place}見`,
        "一齊睇清楚：呢個商場、今日嘅單",
        "放嘅人交單俾職員，換完攞返",
        ...(compact ? [] : ["泊車嗰位報車牌，換到先俾錢"]),
      ].map((x, i) => (
        <li key={x} className="flex gap-2.5">
          <span className="w-7 h-7 rounded-full bg-[#FEE64E] grid place-items-center text-[15px] font-black shrink-0">
            {i + 1}
          </span>
          <span className="pt-0.5">{x}</span>
        </li>
      ))}
      {!compact && (
        <li className="text-[15px] text-muted-foreground">
          換唔到？唔使俾錢，撳「換唔到，取消」，唔會罰。
        </li>
      )}
    </ol>
  );
  if (collapsible) {
    return (
      <details
        className="bg-card rounded-2xl px-4 py-3 group shadow-[var(--shadow-card)]"
        data-testid="parking-handover"
      >
        <summary className="cursor-pointer list-none flex items-start justify-between gap-3">
          <span className="text-sm font-black">{title}</span>
          <span className="shrink-0 text-xs text-muted-foreground pt-0.5 group-open:hidden">
            步驟 ⌄
          </span>
        </summary>
        <div className="pt-2">{steps}</div>
      </details>
    );
  }
  return (
    <div className="space-y-2.5" data-testid="parking-handover">
      <div className="text-[17px] font-black">{title}</div>
      {steps}
    </div>
  );
}
