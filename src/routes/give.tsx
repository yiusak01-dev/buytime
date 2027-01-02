import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { AppLayout } from "@/components/AppLayout";
import { TabHeader } from "@/components/aah/TabHeader";
import { rowTitle } from "@/components/aah/FeedRow";
import { GiveArt, shortMall } from "@/components/aah/Tix";
import { progressOf } from "@/lib/aah/progress";
import { priceLabel } from "@/components/aah/PostCard";
import { useAahState } from "@/lib/aah/store";
import { fmtLeft, useNow } from "@/lib/aah/geo";
import { VERBS } from "@/lib/aah/theme";
import type { Match, Post, ScenarioId } from "@/lib/aah/types";
import type { QuickKind } from "@/lib/aah/draft";

export const Route = createFileRoute("/give")({
  head: () => ({
    meta: [
      { title: "放 · 啱啱好" },
      {
        name: "description",
        content: "用唔着嘅泊車單、排隊飛、優惠券，影相放出去，交俾啱用嘅人；或者開個夾單。",
      },
    ],
  }),
  component: Give,
});

function Give() {
  const { user, posts, matches } = useAahState();
  const now = useNow(15000);

  const mine = useMemo(
    () =>
      user.registered
        ? posts
            .filter(
              (p) =>
                p.authorId === user.id &&
                ((p.status === "open" && p.leaveAt > now) ||
                  // 過咗鐘都留低一陣，唔好靜靜雞唔見咗
                  (["open", "expired"].includes(p.status) && p.leaveAt <= now && now - p.leaveAt < 2 * 3600 * 1000) ||
                  (p.status === "matched" && p.matchId && now - p.createdAt < 12 * 3600 * 1000)),
            )
            .sort((a, b) => b.createdAt - a.createdAt)
        : [],
    [posts, user.id, user.registered, now],
  );
  return (
    <AppLayout tint={VERBS.give.page}>
      <TabHeader active="give" title="放嘢，定搵人夾？" />
      <div className="px-4 pt-2 space-y-3">
        {mine.map((p) => (
          <MyPost key={p.id} post={p} now={now} match={matches.find((x) => x.id === p.matchId && x.status === "active")} meId={user.id} />
        ))}
        <div className="grid grid-cols-2 gap-3">
          {TILES.map((x) => (
            <Link
              key={x.id}
              to="/post/new"
              search={{ quick: x.quick }}
              data-testid={`give-${x.id}`}
              className="rounded-[28px] flex flex-col items-center justify-center gap-3 text-[22px] font-black shadow-[var(--shadow-card)] active:scale-[0.97] transition-transform"
              style={{
                background: x.bg,
                color: x.fg,
                height: mine.length ? 168 : "clamp(190px, calc((100dvh - 290px) / 2), 250px)",
              }}
            >
              {GiveArt[x.id]}
              {x.label}
            </Link>
          ))}
        </div>
      </div>
    </AppLayout>
  );
}

const TILES: { id: ScenarioId; quick: QuickKind; label: string; bg: string; fg: string }[] = [
  { id: "parking", quick: "receipt", label: "泊車單", bg: "#094E3C", fg: "#FFFFFF" },
  { id: "dining", quick: "dining", label: "排隊飛", bg: "#FEE64E", fg: "#10352A" },
  { id: "offer", quick: "offer", label: "優惠券", bg: "#BFE3D0", fg: "#10352A" },
  { id: "groupbuy", quick: "groupbuy", label: "搵人夾單", bg: "#FFFFFF", fg: "#10352A" },
];

/** 你放緊嘅：一行，有人想要就變黃掣 */
function MyPost({ post, now, match, meId }: { post: Post; now: number; match?: Match; meId: string }) {
  const pending = post.interests.filter((i) => i.status === "pending").length;
  const matched = post.status === "matched" && post.matchId;
  const st = match && matched ? progressOf(match, post, meId, now) : null;
  const hot = st ? st.act : matched || (pending > 0 && post.leaveAt > now);
  const off = post.status !== "matched" && post.leaveAt <= now;
  const price = priceLabel(post);
  const inner = (
    <>
      <span className="flex-1 min-w-0">
        <span className="block text-[17px] font-black truncate">
          {rowTitle(post)}
          {price ? `・${price}` : ""}
        </span>
        <span className="block text-[15px] text-muted-foreground truncate">
          {shortMall(post.mallName)}・
          {matched
            ? (st?.line ?? "約咗人")
            : off
              ? "已落架，冇人見到"
            : pending
              ? `${pending} 個人想要`
              : `等緊人・${fmtLeft(post.leaveAt - now)}`}
        </span>
      </span>
      <span
        className="h-11 px-4 rounded-full text-[16px] font-black grid place-items-center shrink-0"
        style={{ background: hot ? "#FDB801" : "#EFF5F1" }}
      >
        {matched ? (st?.cta ?? "睇吓") : off ? "再放" : pending ? "揀人" : "睇吓"}
      </span>
    </>
  );
  const cls =
    "flex items-center gap-3 bg-card rounded-[22px] pl-4 pr-3 py-3 shadow-[var(--shadow-card)]";
  return matched ? (
    <Link
      to="/match/$matchId"
      params={{ matchId: post.matchId! }}
      className={cls}
      data-testid="my-post"
    >
      {inner}
    </Link>
  ) : (
    <Link to="/post/$postId" params={{ postId: post.id }} className={cls} data-testid="my-post">
      {inner}
    </Link>
  );
}
