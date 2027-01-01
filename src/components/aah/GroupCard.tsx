import { fmtClock } from "@/lib/aah/geo";
import { meetAtOf, splitOf, trioPay, usd } from "@/lib/aah/split";
import type { Post } from "@/lib/aah/types";
import { dealText } from "./FeedRow";
import { shortMall } from "./Tix";

/** 夾單卡：邊間舖、幾時見、我俾幾多。發起人同加入者用同一張，數字調轉 */
export function GroupCard({ post, joiner, amAuthor, other, timeLabel = "建議見面", at, meId }: { meId?: string; post: Post; joiner?: number | null; amAuthor: boolean; other?: string; timeLabel?: string; at?: number | null }) {
  const s = splitOf(post, joiner, amAuthor);
  const meet = at ?? meetAtOf(post);
  const known = s.me != null;
  const trio = !known && meId ? trioPay(post, meId) : null;
  // 未計到實數：自己最多俾返原價
  const cap = !known && !trio && s.label !== "到場傾" && (post.needCount ?? 1) > 1 ? s.own : null;
  return (
    <div className="bg-card rounded-[26px] p-4 text-[#10352A] text-left" data-testid="group-card">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[21px] font-black leading-tight">
          {post.shop} {dealText(post.fields)}
        </span>
        <span className="text-[16px] font-bold shrink-0">{shortMall(post.mallName)}</span>
      </div>
      {post.fields.note && <div className="text-[16px] text-muted-foreground">{String(post.fields.note)}</div>}
      <div className="grid grid-cols-2 gap-2.5 mt-3">
        <div className="bg-[#EFF5F1] rounded-[18px] px-3.5 py-3">
          <div className="text-[15px] text-muted-foreground">{timeLabel}</div>
          <div className="text-[26px] font-black leading-tight">{meet ? fmtClock(meet) : "齊人再約"}</div>
          <div className="text-[15px]">{post.shop}門口</div>
        </div>
        <div className="bg-[#EFF5F1] rounded-[18px] px-3.5 py-3">
          <div className="text-[15px] text-muted-foreground">{known || trio ? "你預計俾" : cap ? "你最多俾" : "分錢"}</div>
          <div className="text-[26px] font-black leading-tight" data-testid="my-pay">
            {known ? usd(s.me!) : trio ? usd(trio.me) : cap ? usd(cap) : s.label === "到場傾" ? "到場傾" : "平分"}
          </div>
          <div className="text-[15px]">{known ? `慳 ${usd(s.each!)}` : trio ? `慳 ${usd(trio.each)}` : cap ? "最平嗰件三人平分" : s.short > 0 ? `仲差 ${usd(s.short)}` : s.label === "到場傾" ? "分法未定" : s.label}</div>
        </div>
      </div>
      {known && (
        <div className="border-t-2 border-dashed border-[#CFDCD3] mt-3 pt-2.5 flex justify-between text-[16px] font-bold">
          <span>
            你 {usd(s.me!)}
            <span className="block text-[14px] font-medium text-muted-foreground">件貨 {usd(s.me! + s.each!)}</span>
          </span>
          <span className="text-right">
            {other ?? "佢"} {usd(s.them!)}
            <span className="block text-[14px] font-medium text-muted-foreground">件貨 {usd(s.them! + s.each!)}</span>
          </span>
        </div>
      )}
    </div>
  );
}
