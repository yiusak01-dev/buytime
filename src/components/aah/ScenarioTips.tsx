import { SCENARIOS } from "@/lib/aah/scenarios";
import { discountedRate, mallDiningExtra, mallHasDiningRule } from "@/lib/aah/pricing";
import type { AahMall, ScenarioId } from "@/lib/aah/types";

/**
 * 交收前要知：按場景同角色（俾嘢／接收）顯示規則提示；泊車另外顯示商場換泊車條件（參考）。
 */
export function ScenarioTips({
  scenario,
  role,
  mall,
  title,
}: {
  scenario: ScenarioId;
  role: "giver" | "taker";
  mall?: AahMall | null;
  title?: string;
}) {
  const s = SCENARIOS[scenario];
  const tips = s.tips[role];
  const cond = scenario === "parking" && mall && (mall.condWeekday || mall.condWeekend);
  const disc = cond
    ? (discountedRate(mall!.condWeekday) ?? discountedRate(mall!.condWeekend))
    : null;
  const extra = cond ? mallDiningExtra(mall) : null;
  const diningTier = cond && extra == null && mallHasDiningRule(mall);

  return (
    <div className="bg-[#FFF6CC] text-[#10352A] rounded-2xl px-4 py-3 space-y-2.5">
      <div className="text-[17px] font-black">{title ?? "留意"}</div>
      <ul className="space-y-1.5 text-[16px] leading-snug list-disc pl-5">
        {tips.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      {cond && (
        <div className="bg-white/70 rounded-xl px-3 py-2.5 text-[15px] leading-relaxed space-y-1">
          <div className="font-black">{mall!.name} 換泊車條件</div>
          {mall!.condWeekday && <div>平日：{mall!.condWeekday}</div>}
          {mall!.condWeekend && mall!.condWeekend !== mall!.condWeekday && (
            <div>假日：{mall!.condWeekend}</div>
          )}
          {disc != null && <div className="font-bold">換到之後每個鐘仲要俾 ${disc}</div>}
          {extra != null && <div className="font-bold">有餐廳單，多換 {extra} 個鐘</div>}
          {diningTier && <div className="font-bold">最高嗰級要有一張餐廳單</div>}
          {mall!.stacking && !mall!.stacking.includes("待確認") && (
            <div>夾單：{mall!.stacking}</div>
          )}
        </div>
      )}
      <div className="text-[14px]">以商場最新公布為準。啱啱好唔經手錢。</div>
    </div>
  );
}
