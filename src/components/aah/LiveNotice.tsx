import { pauseFor, useLive } from "@/lib/aah/notices";
import { shortMall } from "./Tix";
import { CAT_STYLE } from "@/lib/aah/theme";

/** 搵嘅最頂：暫停（紅）同公告（黃）。冇就乜都唔出 */
export function LiveNotice({ mallId }: { mallId?: string }) {
  const { notices, pauses } = useLive();
  const paused = pauseFor(pauses, mallId) ?? pauses.find((p) => !p.mall_id || p.mall_id === mallId);
  const shown = notices.filter((n) => !n.mall_id || n.mall_id === mallId).slice(0, 2);
  if (!paused && !shown.length) return null;
  return (
    <div className="space-y-2" role="status" data-testid="live-notice">
      {paused && (
        <div className="rounded-[20px] bg-[#B3261E] text-white px-4 py-3.5 text-[17px] font-black">
          {paused.scenario ? CAT_STYLE[paused.scenario].short : ""}暫停緊，遲啲再試
          <span className="block text-[15px] font-bold">約好咗嘅照樣去得</span>
        </div>
      )}
      {shown.map((n) => (
        <div key={n.id} className="rounded-[20px] bg-[#FEE64E] text-[#10352A] px-4 py-3.5 text-[17px] font-black break-words">
          {n.mall_name ? `${shortMall(n.mall_name)}：` : ""}
          {n.text}
        </div>
      ))}
    </div>
  );
}
