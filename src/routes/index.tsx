import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { TabHeader } from "@/components/aah/TabHeader";
import { LiveBanner } from "@/components/aah/LiveBanner";
import { LiveNotice } from "@/components/aah/LiveNotice";
import { LockRow } from "@/components/aah/Group";
import { GiveArt, TicketCard, shortMall } from "@/components/aah/Tix";
import { DemoBadge } from "@/components/aah/ui";
import { useQuickInterest } from "@/components/aah/useQuickInterest";
import {
  aah,
  isDemoForced,
  isOffline,
  useAahMode,
  useAahState,
  MAX_PINNED_PER_MALL,
} from "@/lib/aah/store";
import { useAahMalls, nearbyMalls, distanceM } from "@/lib/aah/malls";
import { useCurrentMall, useNow, useViewMall } from "@/lib/aah/geo";
import { SCENARIOS } from "@/lib/aah/scenarios";
import { cn } from "@/lib/utils";
import { CAT_STYLE, FIND_SCENARIOS, FREE_LIMIT, VERBS } from "@/lib/aah/theme";
import type { Post, ScenarioId } from "@/lib/aah/types";
import { logEvent } from "@/lib/aah/track";

type HomeSearch = { cat?: ScenarioId; how?: "1" };

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): HomeSearch => ({
    cat:
      typeof s.cat === "string" && ["parking", "dining", "offer", "groupbuy"].includes(s.cat)
        ? (s.cat as ScenarioId)
        : undefined,
    how: s.how === "1" || s.how === 1 ? "1" : undefined,
  }),
  head: () => ({
    meta: [
      { title: "啱啱好 · 啱時間 啱地方 啱啱好" },
      {
        name: "description",
        content: "香港商場即時配對：泊車單、餐廳排隊飛、優惠券、夾單。用唔着嘅交俾啱用嘅人。",
      },
      { property: "og:title", content: "啱啱好 · 有人用唔着，有人啱用" },
      {
        property: "og:description",
        content: "泊車單、餐廳排隊飛、優惠券、夾單：同一個商場、同一時間，即時配對。",
      },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Home,
});

function Home() {
  const { cat } = Route.useSearch();
  const { user, posts } = useAahState();
  const { malls, isSample } = useAahMalls();
  const view = useViewMall(malls);
  const here = useCurrentMall(malls);
  const now = useNow(15000);
  const mode = useAahMode();
  const { ask, sheet } = useQuickInterest();
  const [filter, setFilter] = useState<ScenarioId | null>(cat ?? null);
  useEffect(() => setFilter(cat ?? null), [cat]);

  const mall = view.mall;
  useEffect(() => {
    if (mall) aah.ensureDemoPosts(mall);
  }, [mall?.id, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const mallById = useMemo(() => new Map(malls.map((m) => [m.id, m])), [malls]);
  const live = useMemo(
    () => posts.filter((p) => p.status === "open" && p.leaveAt > now),
    [posts, now],
  );
  // 「搵」：有人放出嚟嘅泊車單、排隊飛、優惠券、夾單（想要嘅喺「放」版面）
  const findable = useMemo(
    () => live.filter((p) => FIND_SCENARIOS.includes(p.scenario) && p.direction !== "want"),
    [live],
  );

  const feed = useMemo(() => {
    const newest = (a: Post, b: Post) => b.createdAt - a.createdAt;
    if (!mall)
      return {
        main: [] as Post[],
        others: [...findable].sort(newest).slice(0, 40),
      };
    const here = findable.filter((p) => p.mallId === mall.id);
    const pinned = here
      .filter((p) => (p.pinnedUntil ?? 0) > now)
      .sort((a, b) => (b.pinnedUntil ?? 0) - (a.pinnedUntil ?? 0))
      .slice(0, MAX_PINNED_PER_MALL);
    const pinnedIds = new Set(pinned.map((p) => p.id));
    const rest = here.filter((p) => !pinnedIds.has(p.id)).sort(newest);
    const near = nearbyMalls(malls, mall);
    const nearIds = new Set(near.map((m) => m.id));
    const nearLive = findable.filter((p) => nearIds.has(p.mallId));
    const nearbyPinned = nearLive.filter(
      (p) => (p.pinnedUntil ?? 0) > now && SCENARIOS[p.scenario].pushNearby,
    );
    let others: Post[] = [];
    if (here.length === 0) {
      others = nearLive
        .filter((p) => !nearbyPinned.includes(p))
        .sort(newest)
        .slice(0, 20);
      // 附近都冇：出全港最新，好奇打開嘅人都有嘢睇
      if (others.length === 0 && nearbyPinned.length === 0) {
        others = findable
          .filter((p) => p.mallId !== mall.id)
          .sort(newest)
          .slice(0, 20);
      }
    }
    return { main: [...pinned, ...nearbyPinned, ...rest], others };
  }, [findable, mall, malls, now]);

  // 未註冊：每組睇到頭 3 個，其餘鎖住
  const limited = !user.registered;
  const unlock = () => ask("註冊咗就睇晒全部，免費");

  const hereCount = feed.main.length;

  // 搵唔到嘢：記低（每個商場一次），每週問題報告用
  useEffect(() => {
    if (!mall || hereCount > 0 || mode !== "remote") return;
    const key = `aah:empty:${mall.id}:all`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      /* 記唔到就照記 */
    }
    logEvent("feed_empty", { mall: mall.id, cat: "all" });
  }, [mall?.id, hereCount, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const whereOf = (p: Post) => {
    const m = mallById.get(p.mallId);
    if (mall && m?.id === mall.id) return undefined;
    const name = shortMall(p.mallName);
    if (!mall || !m) return name;
    const mins = Math.max(1, Math.round(distanceM(mall.lat, mall.lng, m.lat, m.lng) / 80));
    return mins <= 20 ? `${name} 行 ${mins} 分鐘` : name;
  };

  const all = [...feed.main, ...feed.others];
  const inCat = filter ? all.filter((p) => p.scenario === filter) : all;
  // 未註冊：每類睇頭幾個
  const seen: Partial<Record<ScenarioId, number>> = {};
  const shown = limited
    ? inCat.filter((p) => (seen[p.scenario] = (seen[p.scenario] ?? 0) + 1) <= FREE_LIMIT)
    : inCat;
  const locked = inCat.length - shown.length;
  const showOthers = feed.main.length === 0 && feed.others.length > 0;

  const title =
    hereCount > 0 ? (
      <>
        而家有 <b>{inCat.length}</b> 個{filter ? CAT_STYLE[filter].short : "着數"}
      </>
    ) : showOthers ? (
      mall ? (
        <>
          呢度未有人放，附近有 <b>{inCat.length}</b> 個
        </>
      ) : (
        <>
          全港有 <b>{inCat.length}</b> 個着數
        </>
      )
    ) : (
      <>暫時未有人放</>
    );

  return (
    <AppLayout tint={VERBS.find.page}>
      <TabHeader active="find" title={title} />

      <div className="grid grid-cols-5 gap-1.5 px-3.5 pt-4 pb-1">
        {[null, ...FIND_SCENARIOS].map((id) => (
          <button
            key={id ?? "all"}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={cn(
              "h-11 rounded-full text-[15px] font-bold transition-colors",
              filter === id ? "bg-[#094E3C] text-white" : "bg-card text-[#10352A]",
            )}
          >
            {id ? SHORT[id] : "全部"}
          </button>
        ))}
      </div>

      <div className="px-4 pt-2 space-y-3">
        {here.mall && mall && here.mall.id !== mall.id && !view.nearest && (
          <div className="text-[15px] font-bold px-1" data-testid="browsing">
            睇緊{shortMall(mall.name)}・你喺{shortMall(here.mall.name)}
          </div>
        )}
        <LiveNotice mallId={mall?.id} />
        <LiveBanner />
        {mode === "local" && isOffline() && (
          <div
            data-testid="offline"
            className="flex items-center gap-2 text-[15px] text-red-800 bg-red-50 border border-red-200 rounded-2xl px-4 py-3"
          >
            <span>連唔到網絡</span>
            <button
              onClick={() => window.location.reload()}
              className="ml-auto shrink-0 font-black underline"
            >
              再試
            </button>
          </div>
        )}
        {(mode === "local" && !isOffline()) || (mode === "remote" && isSample) ? (
          <div className="flex items-center gap-2 text-[14px] text-amber-900 px-1">
            <DemoBadge />
            <span>{mode === "local" ? "示範，唔係真人" : "商場資料讀唔到，用緊示範"}</span>
            {isDemoForced() && (
              <a href="/?demo=0" className="ml-auto shrink-0 font-bold underline">
                離開示範
              </a>
            )}
          </div>
        ) : null}

        {shown.map((p) => (
          <TicketCard
            key={p.id}
            post={p}
            mall={mallById.get(p.mallId)}
            now={now}
            meId={user.id}
            where={whereOf(p)}
          />
        ))}
        {locked > 0 && <LockRow count={locked} onClick={unlock} />}

        {filter === "groupbuy" && (
          <Link
            to="/post/new"
            search={{ quick: "groupbuy" }}
            data-testid="start-group"
            className="h-[56px] rounded-full border-2 border-[#094E3C] text-[18px] font-black grid place-items-center"
          >
            我想搵人夾
          </Link>
        )}
        {inCat.length === 0 && <Empty cat={filter} notify={user.notifyOpportunities} />}
      </div>
      {sheet}
    </AppLayout>
  );
}

const SHORT: Record<ScenarioId, string> = {
  parking: "泊車",
  dining: "排隊",
  offer: "優惠券",
  groupbuy: "夾單",
};

/** 冇嘢：一幅圖、兩粒掣 */
function Empty({ cat, notify }: { cat: ScenarioId | null; notify: boolean }) {
  return (
    <div
      className="bg-card rounded-[26px] p-6 text-center space-y-4"
      data-testid={cat ? "empty-cat" : "empty-here"}
    >
      <div className="mx-auto w-36 h-36 rounded-full grid place-items-center bg-[#CFE6DA]">
        {GiveArt[cat ?? "groupbuy"]}
      </div>
      <div className="text-[20px] font-black">
        {cat ? `暫時冇${CAT_STYLE[cat].short}` : "做第一個放嘢嘅人"}
      </div>
      <div className="flex flex-col gap-2">
        <Link
          to="/give"
          className="h-14 rounded-full font-black text-[18px] grid place-items-center bg-[#FDB801] text-[#10352A]"
        >
          {cat === "groupbuy" ? "自己開個夾單" : "放嘢出去"}
        </Link>
        <button
          onClick={() => {
            aah.updateUser({ notifyOpportunities: true });
            toast.success("有新嘢會通知你");
          }}
          className="h-12 rounded-full font-bold inline-flex items-center justify-center gap-1.5"
        >
          <Bell className="w-5 h-5" /> {notify ? "有新嘢會通知你" : "有新嘢通知我"}
        </button>
      </div>
    </div>
  );
}
