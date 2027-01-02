import { fmtClock } from "@/lib/aah/geo";
import { meetAtOf } from "@/lib/aah/split";
import type { Post } from "@/lib/aah/types";
import { dealText } from "./FeedRow";
import { shortMall } from "./Tix";

/** 夾單卡：夾咩、幾時見、喺邊見。錢點分見面自己傾，唔喺度計 */
export function GroupCard({ post, at, timeLabel = "建議見面" }: { post: Post; at?: number | null; timeLabel?: string }) {
  const meet = at ?? meetAtOf(post);
  return (
    <div className="bg-card rounded-[26px] p-4 text-[#10352A] text-left" data-testid="group-card">
      <div className="text-[24px] font-black leading-tight">
        {post.shop} {dealText(post.fields)}
      </div>
      {post.fields.note && <div className="text-[17px] text-muted-foreground">{String(post.fields.note)}</div>}
      <div className="grid grid-cols-2 gap-2.5 mt-3">
        <div className="bg-[#EFF5F1] rounded-[18px] px-3.5 py-3">
          <div className="text-[15px] text-muted-foreground">{timeLabel}</div>
          <div className="text-[26px] font-black leading-tight">{meet ? fmtClock(meet) : "齊人再約"}</div>
        </div>
        <div className="bg-[#EFF5F1] rounded-[18px] px-3.5 py-3 min-w-0">
          <div className="text-[15px] text-muted-foreground">{shortMall(post.mallName)}</div>
          <div className="text-[20px] font-black leading-tight break-words">{post.shop}門口</div>
        </div>
      </div>
      <div className="text-[16px] font-bold mt-3">錢點分，見面自己傾</div>
    </div>
  );
}
