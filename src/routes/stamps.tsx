import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, Search } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { BottomSheet } from "@/components/aah/ui";
import { Seal, Stamp, stampTier } from "@/components/aah/Tix";
import { useAahMalls } from "@/lib/aah/malls";
import { useCurrentMall } from "@/lib/aah/geo";
import { stampName, useStamps, type District } from "@/lib/aah/stamps";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/stamps")({
  validateSearch: (s: Record<string, unknown>): { d?: string } => ({
    d: typeof s.d === "string" ? s.d : undefined,
  }),
  head: () => ({ meta: [{ title: "印花簿 · 啱啱好" }] }),
  component: StampBook,
});

type Item = District["malls"][number];

/** 印花簿：一區一行，撳開先見到圈；可以打名搵。儲幾多個都唔會一條長龍 */
function StampBook() {
  const navigate = useNavigate();
  const { d } = Route.useSearch();
  const { malls } = useAahMalls();
  const current = useCurrentMall(malls);
  const { districts, stamps, totalMalls } = useStamps(malls);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(d ?? null);
  const [more, setMore] = useState(false);
  const [pick, setPick] = useState<{ item: Item; district: string } | null>(null);

  const hereKey = current.mall ? stampName(current.mall.name) : null;
  const hereDistrict = hereKey
    ? districts.find((x) => x.malls.some((m) => m.key === hereKey))?.name
    : undefined;

  const { top, rest } = useMemo(() => {
    const sorted = [...districts].sort(
      (a, b) =>
        Number(b.name === hereDistrict) - Number(a.name === hereDistrict) ||
        b.got - a.got ||
        b.malls.length - a.malls.length,
    );
    return {
      top: sorted.filter((x) => x.got > 0 || x.name === hereDistrict || x.name === d),
      rest: sorted.filter((x) => !(x.got > 0 || x.name === hereDistrict || x.name === d)),
    };
  }, [districts, hereDistrict, d]);

  const key = q.trim().toLowerCase();
  const hits = key
    ? districts
        .flatMap((x) => x.malls.map((item) => ({ item, district: x.name })))
        .filter((x) => x.item.name.toLowerCase().includes(key) || x.district.includes(key))
        .sort((a, b) => b.item.count - a.item.count)
    : [];

  const grid = (items: { item: Item; district: string }[]) => (
    <div className="grid grid-cols-3 gap-y-3.5 justify-items-center">
      {items.map((x) => (
        <button key={x.item.key} type="button" onClick={() => setPick(x)} className="rounded-full">
          <Stamp name={x.item.name} count={x.item.count} here={x.item.key === hereKey} />
        </button>
      ))}
    </div>
  );

  const row = (x: District) => {
    const on = open === x.name;
    const done = x.full && x.got > 0;
    return (
      <section
        key={x.name}
        className="bg-card rounded-[24px] shadow-[var(--shadow-card)]"
        data-testid="district"
      >
        <button
          type="button"
          aria-expanded={on}
          onClick={() => setOpen(on ? null : x.name)}
          className="w-full min-h-[68px] pl-4 pr-3.5 flex items-center gap-3 text-left"
        >
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-2 text-[19px] font-black">
              {x.name}
              {x.name === hereDistrict && (
                <span className="text-[13px] font-black bg-[#FEE64E] rounded-full px-2 py-0.5">
                  你喺度
                </span>
              )}
            </span>
            <span className="block h-2 rounded-full bg-[#E3EBE5] mt-1.5 overflow-hidden">
              <span
                className="block h-2 rounded-full"
                style={{
                  width: `${(x.got / x.malls.length) * 100}%`,
                  background: done ? "#FDB801" : "#14704F",
                }}
              />
            </span>
          </span>
          <span className="text-[18px] font-black tabular-nums shrink-0">
            {x.got}/{x.malls.length}
          </span>
          {x.seal ? (
            <SealDot done={done} />
          ) : (
            <span className="w-[38px] grid place-items-center">
              <ChevronDown
                className={cn("w-5 h-5 text-[#7E9188] transition-transform", on && "rotate-180")}
                strokeWidth={3}
              />
            </span>
          )}
        </button>
        {on && (
          <div className="px-2 pb-5 pt-1">
            {x.seal && (
              <div
                className="mx-1.5 mb-4 rounded-[18px] px-3.5 py-3 flex items-center gap-3 text-[16px] font-bold"
                style={{ background: done ? "#FFF6CC" : "#EFF5F1" }}
              >
                {done ? (
                  <Seal district={x.name} malls={x.malls.length} size={84} />
                ) : (
                  <SealDot done={false} />
                )}
                {done
                  ? `儲齊 ${x.malls.length} 個，${x.name}通！`
                  : `爭 ${x.malls.length - x.got} 個，揭曉隱藏印花`}
              </div>
            )}
            {grid(x.malls.map((item) => ({ item, district: x.name })))}
          </div>
        )}
      </section>
    );
  };

  const tier = pick ? stampTier(pick.item.count) : null;
  return (
    <AppLayout hideNav>
      <header className="sticky top-0 z-30 bg-[#094E3C] text-white px-4 pb-4 rounded-b-[30px] pt-[max(0.9rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <button
            onClick={() =>
              window.history.length > 1 ? window.history.back() : navigate({ to: "/me" })
            }
            aria-label="返回"
            className="w-[46px] h-[46px] grid place-items-center rounded-full bg-[#1C6350] shrink-0"
          >
            <ArrowLeft className="w-6 h-6" strokeWidth={2.8} />
          </button>
          <h1 className="flex-1 text-[24px] font-black">印花簿</h1>
          <span className="text-[17px] font-bold">
            <b className="text-[30px] font-black text-[#FEE64E]">{stamps.length}</b>／{totalMalls}
          </span>
        </div>
        <label className="mt-3.5 h-[50px] rounded-full bg-white text-[#10352A] flex items-center gap-2.5 px-4">
          <Search className="w-5 h-5 text-[#094E3C]" strokeWidth={3} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搵商場或者地區"
            aria-label="搵商場或者地區"
            className="flex-1 min-w-0 bg-transparent outline-none text-[17px]"
          />
        </label>
      </header>

      <div className="px-4 pt-3.5 pb-8 space-y-2.5">
        {key ? (
          <>
            {hits.length > 0 && (
              <div className="bg-card rounded-[24px] px-2 py-4">{grid(hits.slice(0, 12))}</div>
            )}
            <div className="text-center text-[16px] text-muted-foreground py-2">
              {hits.length === 0
                ? "搵唔到"
                : hits.length > 12
                  ? "打多個字，搵準啲"
                  : `搵到 ${hits.length} 個`}
            </div>
          </>
        ) : (
          <>
            {top.map(row)}
            {rest.length > 0 && (
              <button
                type="button"
                aria-expanded={more}
                onClick={() => setMore((v) => !v)}
                className="w-full h-[58px] rounded-[24px] border-2 border-[#D5DDD5] text-[17px] font-bold text-muted-foreground"
              >
                {more
                  ? "收埋"
                  : top.length
                    ? `仲有 ${rest.length} 區未去過`
                    : `${rest.length} 區，撳開睇`}
              </button>
            )}
            {more && rest.map(row)}
          </>
        )}
      </div>

      <BottomSheet open={!!pick} onClose={() => setPick(null)}>
        {pick && tier && (
          <div className="flex flex-col items-center text-center pb-3">
            <Stamp name={pick.item.name} count={pick.item.count} size={148} />
            <div className="text-[24px] font-black mt-4">{pick.item.name}</div>
            <div className="text-[17px] font-bold text-[#14704F]">
              {pick.item.count ? `${tier.name}・${pick.item.count} 次` : "未儲到"}
            </div>
            <div className="text-[16px] text-muted-foreground mt-1">
              {!pick.item.count
                ? `${pick.district}・交收一次就有`
                : `最近 ${new Date(pick.item.last).toLocaleDateString("zh-HK", { month: "numeric", day: "numeric", timeZone: "Asia/Hong_Kong" })}${
                    tier.next
                      ? `・再 ${tier.next - pick.item.count} 次變${tier.next === 5 ? "銀印" : "金印"}`
                      : ""
                  }`}
            </div>
            <div className="text-[14px] text-muted-foreground mt-3">
              一日一個商場計一次；同一個人一星期計一次
            </div>
          </div>
        )}
      </BottomSheet>
    </AppLayout>
  );
}

/** 地區印細圖：未儲齊係「?」 */
function SealDot({ done }: { done: boolean }) {
  return (
    <span
      aria-label={done ? "地區印揭曉咗" : "地區印未揭曉"}
      className="w-[38px] h-[38px] rounded-full grid place-items-center text-[17px] font-black shrink-0"
      style={
        done
          ? { background: "#094E3C", color: "#FEE64E" }
          : { border: "2px dashed #A9B8B0", color: "#5A7066" }
      }
    >
      {done ? "通" : "?"}
    </span>
  );
}
