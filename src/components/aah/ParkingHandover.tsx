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
  const title = "點樣交收：一齊去換泊車，張單唔使交俾對方";
  const steps = (
    <ul className="text-[13px] leading-relaxed space-y-0.5 text-foreground/80">
      <li>
        🔍 要嘅人（想用泊車優惠嗰位）：確認張單係咪<b>{mall?.name ?? "呢個商場"}</b>嘅單、係咪今日，第二個商場嘅單喺度換唔到
      </li>
      <li>📍 喺{place}見面，現場一齊換</li>
      <li>🧾 放嘅人（提供單據嗰位）自己將單據同信用卡底單交俾職員，換完攞返</li>
      {!compact && <li>🚗 要嘅人自己報車牌俾職員，換到先俾錢</li>}
      {!compact && <li>❌ 職員話張單換唔到：唔使俾錢，撳「取消今次交收」就得，唔會當你臨時取消</li>}
    </ul>
  );
  if (collapsible) {
    return (
      <details
        className="bg-card rounded-2xl px-4 py-3 group shadow-[var(--shadow-card)]"
        data-testid="parking-handover"
      >
        <summary className="cursor-pointer list-none flex items-start justify-between gap-3">
          <span className="text-sm font-black">{title}</span>
          <span className="shrink-0 text-xs text-muted-foreground pt-0.5 group-open:hidden">步驟 ⌄</span>
        </summary>
        <div className="pt-2">{steps}</div>
      </details>
    );
  }
  return (
    <div className="bg-card rounded-2xl px-4 py-3 space-y-1.5 shadow-[var(--shadow-card)]" data-testid="parking-handover">
      <div className="text-sm font-black">{title}</div>
      {steps}
    </div>
  );
}
