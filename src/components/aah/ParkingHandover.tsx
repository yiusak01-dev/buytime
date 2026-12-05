import { redeemPlaceText } from "@/lib/aah/malls";
import type { AahMall } from "@/lib/aah/types";

/**
 * 泊車單點樣交收：一齊去換，張單同信用卡底單唔使交俾陌生人。
 * 提要嘅人睇清楚張單係咪呢個商場、今日嘅單：有人可能求其放第二個商場嘅單。
 * 換泊車地點只會用商場官網寫明、記低咗出處嘅資料；冇就唔寫樓層。
 */
export function ParkingHandover({ mall, compact = false }: { mall?: AahMall | null; compact?: boolean }) {
  const place = redeemPlaceText(mall);
  return (
    <div
      className="rounded-2xl px-4 py-3 space-y-1.5 border"
      style={{ background: "#E5EEFC", borderColor: "#C9D9F7", color: "#1F3F86" }}
      data-testid="parking-handover"
    >
      <div className="text-sm font-black">點樣交收：一齊去換泊車，張單唔使交俾對方</div>
      <ul className="text-[13px] leading-relaxed space-y-0.5">
        <li>
          🔍 要嘅人（想用泊車優惠嗰位）：確認張單係咪<b>{mall?.name ?? "呢個商場"}</b>嘅單、係咪今日，第二個商場嘅單喺度換唔到
        </li>
        <li>📍 喺{place}見面，現場一齊換</li>
        <li>🧾 放嘅人（提供單據嗰位）自己將單據同信用卡底單交俾職員，換完攞返</li>
        {!compact && <li>🚗 要嘅人自己報車牌俾職員，換到先俾錢</li>}
        {!compact && <li>❌ 職員話張單換唔到：唔使俾錢，撳「取消今次交收」就得，唔會當你臨時取消</li>}
      </ul>
    </div>
  );
}
