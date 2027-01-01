import { useEffect, useMemo, useRef, useState } from "react";
import { BottomBar } from "./BottomBar";
import { SCENARIOS } from "@/lib/aah/scenarios";
import { fmtClock } from "@/lib/aah/geo";
import { shopInList, shopMatches } from "@/lib/aah/receipt";
import type { MallShop } from "@/lib/aah/receipt";
import { dealSaving, usd } from "@/lib/aah/split";
import { shortMall } from "./Tix";

/**
 * 開夾單：一條問題問完自動彈下一條；填咗嘅縮做一行，撳「改」就返去。
 * 時間分兩個：見面時間，同埋早啲截止搵人（留時間行過去）。
 */
export type GroupInput = { shop: string; fields: Record<string, string | number>; needCount: number; leaveAt: number };

const MIN = 60000;
type Key = "shop" | "deal" | "money" | "split" | "at";
const DEALS = ["第二件半價", "買一送一", "買二送一", "滿額減"];

type Saved = { t: number; shop: string; deal: string; own: string; mine: string; need: string; off: string; split: "half" | "talk" | ""; at: number | null; custom: string; people: number; note: string; edit: Key | null };
let saved: Saved | null = null;
let posted = false;
/** 放咗出去就唔使再記住 */
export const clearGroupDraft = () => void (posted = true);

export function GroupForm({ mallName, shops, now, busy, blocked, onSubmit }: { mallName?: string; shops: MallShop[]; now: number; busy: boolean; blocked?: string | null; onSubmit: (g: GroupInput) => void }) {
  // 填到一半走開咗（例如睇私隱政策）：返嚟照用返
  const [d] = useState(() => (saved && Date.now() - saved.t < 10 * MIN ? saved : null));
  const [shop, setShop] = useState(d ? d.shop : "");
  const [deal, setDeal] = useState(d ? d.deal : "");
  const [own, setOwn] = useState(d ? d.own : "");
  const [mine, setMine] = useState(d ? d.mine : "");
  const [need, setNeed] = useState(d ? d.need : "");
  const [off, setOff] = useState(d ? d.off : "");
  const [split, setSplit] = useState<"half" | "talk" | "">(d ? d.split : "");
  const [at, setAt] = useState<number | null>(d ? d.at : null);
  const [custom, setCustom] = useState(d ? d.custom : "");
  const [people, setPeople] = useState(d ? d.people : 1);
  const [note, setNote] = useState(d ? d.note : "");
  const [edit, setEdit] = useState<Key | null>(d ? d.edit : "shop");

  const keep = useRef<Saved | null>(null);
  keep.current = { t: Date.now(), shop, deal, own, mine, need, off, split, at, custom, people, note, edit };
  useEffect(() => {
    posted = false;
    return () => {
      saved = !posted && keep.current?.shop ? { ...keep.current, t: Date.now() } : null;
    };
  }, []);

  const three = deal === "買二送一";
  const full = deal === "滿額減";
  const filled: Record<Key, boolean> = {
    shop: !!shop.trim(),
    deal: !!deal,
    money: !!Number(mine) && (!full || (!!Number(need) && !!Number(off))),
    split: !!split,
    at: !!at && at > now + 5 * MIN,
  };
  const order: Key[] = ["shop", "deal", "money", "split", "at"];
  const cur = edit ?? order.find((k) => !filled[k]) ?? null;
  const next = (from: Key) => setEdit(order.find((k) => k !== from && !filled[k]) ?? null);

  // 見面時間：逢 5 分鐘一格，最快 15 分鐘後（夠時間搵人同行過去）
  const first = Math.ceil((now + 15 * MIN) / (5 * MIN)) * 5 * MIN;
  const times = [0, 10, 25, 40].map((x) => first + x * MIN);
  const gap = (t: number) => (t - now >= 20 * MIN ? 10 : 5) * MIN;
  const cutoff = at ? at - gap(at) : null;

  const suggestions = useMemo(() => {
    const hit = shop.trim() ? shopMatches(shop, shops).map((x) => x.name) : [];
    if (hit.length) return hit;
    const ok = SCENARIOS.groupbuy.shopSuggestions.filter((n) => shopInList(n, shops));
    return ok.length ? ok : shops.slice(0, 6).map((x) => x.name);
  }, [shop, shops]);

  const a = Number(mine) || 0;
  const example = (() => {
    if (split !== "half") return "分錢：到場先傾";
    if (full) return Number(need) > a ? `仲差 ${usd(Number(need) - a)}，減到嘅錢平分` : "夠數喇，減到嘅錢平分";
    const s = dealSaving({ deal }, a, a);
    return s ? `佢都買 ${usd(a)} 嘅話，每人俾 ${usd(a - s / 2)}` : "慳到嘅錢平分";
  })();

  const rows: { k: Key; n: string; v: string }[] = [
    { k: "shop", n: "舖頭", v: shop },
    { k: "deal", n: "優惠", v: `${deal}${three ? `・搵 ${people} 人` : ""}` },
    { k: "money", n: full ? "銀碼" : "你嗰件", v: full ? `滿 $${need} 減 $${off}・你買 $${mine}` : `$${mine}` },
    { k: "split", n: "分錢", v: split === "half" ? "平分慳到嘅錢" : "到場先傾" },
    { k: "at", n: "見面", v: at ? fmtClock(at) : "" },
  ];
  const ready = !cur && order.every((k) => filled[k]);

  function pickCustom(v: string) {
    setCustom(v);
    const m = v.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return;
    const hk = new Date(now + 8 * 3600_000);
    const t = Date.UTC(hk.getUTCFullYear(), hk.getUTCMonth(), hk.getUTCDate(), Number(m[1]), Number(m[2])) - 8 * 3600_000;
    setAt(t);
  }

  return (
    <>
      <div className="px-4 pt-3 pb-6 space-y-2.5" data-testid="group-form">
        {rows
          .filter((r) => filled[r.k] && r.k !== cur)
          .map((r) => (
            <button key={r.k} type="button" onClick={() => setEdit(r.k)} className="w-full min-h-[54px] bg-card rounded-[20px] px-4 py-2 flex items-center gap-3 text-left">
              <span className="w-[62px] shrink-0 text-[16px] text-muted-foreground">{r.n}</span>
              <span className="flex-1 min-w-0 text-[18px] font-black break-words">{r.v}</span>
              <span className="text-[16px] font-bold underline underline-offset-4">改</span>
            </button>
          ))}

        {cur === "shop" && (
          <Box title="邊間舖？">
            <input value={shop} onChange={(e) => setShop(e.target.value.slice(0, 30))} placeholder="打舖名" aria-label="邊間舖？" className={inputCls} />
            <div className="flex flex-wrap gap-2">
              {suggestions.map((n) => (
                <Pill key={n} on={shop === n} onClick={() => { setShop(n); next("shop"); }}>
                  {n}
                </Pill>
              ))}
            </div>
            {shop.trim() && !suggestions.includes(shop) && <Go onClick={() => next("shop")}>就係呢間</Go>}
          </Box>
        )}
        {cur === "deal" && (
          <Box title="有咩優惠？">
            <div className="flex flex-wrap gap-2">
              {DEALS.map((d) => (
                <Pill key={d} on={deal === d} onClick={() => { setDeal(d); setPeople(d === "買二送一" ? 2 : 1); next("deal"); }}>
                  {d}
                </Pill>
              ))}
            </div>
            <input value={own} onChange={(e) => setOwn(e.target.value.slice(0, 40))} placeholder="或者自己寫" aria-label="自己寫優惠" className={inputCls} />
            {own.trim() && (
              <div className="flex items-center gap-3">
                <span className="text-[14px] text-muted-foreground">{own.length}/40</span>
                <span className="flex-1"><Go onClick={() => { setDeal(own.trim()); setPeople(1); next("deal"); }}>用呢個</Go></span>
              </div>
            )}
          </Box>
        )}
        {cur === "money" && (
          <Box title={full ? "滿幾多、減幾多？" : "你買嗰件幾錢？"}>
            {full && (
              <div className="grid grid-cols-2 gap-2">
                <Money label="滿" value={need} onChange={setNeed} ph="例如 500" />
                <Money label="減" value={off} onChange={setOff} ph="例如 100" />
              </div>
            )}
            <Money label={full ? "你買緊" : ""} value={mine} onChange={setMine} ph={full ? "例如 320" : "例如 500"} />
            <Go disabled={!filled.money} onClick={() => next("money")}>
              {full && filled.money && Number(need) > a ? `仲差 $${Number(need) - a}，下一步` : "下一步"}
            </Go>
          </Box>
        )}
        {cur === "split" && (
          <Box title="點分？">
            <div className="grid gap-2">
              <Big on={split === "half"} t="平分慳到嘅錢" d={three ? "三個人慳返一樣多" : "兩個人慳返一樣多"} onClick={() => { setSplit("half"); next("split"); }} />
              <Big on={split === "talk"} t="到場先傾" d="未定，見面再講" onClick={() => { setSplit("talk"); next("split"); }} />
            </div>
          </Box>
        )}
        {cur === "at" && (
          <Box title="幾時見？">
            <div className="grid grid-cols-2 gap-2">
              {times.map((t) => (
                <Big key={t} on={at === t} t={fmtClock(t)} d={`${Math.round((t - now) / MIN)} 分鐘後`} onClick={() => { setAt(t); setCustom(""); next("at"); }} />
              ))}
            </div>
            <label className="flex items-center gap-3 text-[17px] font-bold">
              自己揀
              <input type="time" value={custom} onChange={(e) => pickCustom(e.target.value)} aria-label="自己揀見面時間" className="flex-1 h-12 rounded-[16px] bg-[#EFF5F1] px-4 text-[18px] outline-none" />
            </label>
            {custom && !filled.at && <div className="text-[15px] font-bold text-[#B3261E]">要最少 5 分鐘之後</div>}
            {custom && filled.at && <Go onClick={() => next("at")}>{fmtClock(at!)} 見</Go>}
          </Box>
        )}

        {ready && cutoff && (
          <>
            <div className="bg-[#E3F5EC] rounded-[22px] px-4 py-3.5" data-testid="group-summary">
              <div className="text-[18px] font-black">{example}</div>
              <div className="text-[16px]">
                {fmtClock(cutoff)} 截止搵人，{fmtClock(at!)} 喺{shop}門口見
              </div>
            </div>
            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 40))} placeholder="買咩？例如 波鞋（可以唔填）" aria-label="買咩" className={`${inputCls} !bg-card`} />
            {three && (
              <div className="flex items-center gap-2 text-[17px] font-bold px-1">
                搵幾多人？
                {[1, 2].map((n) => (
                  <Pill key={n} on={people === n} onClick={() => setPeople(n)}>
                    {n} 人
                  </Pill>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <BottomBar>
        <button
          type="button"
          disabled={!ready || busy || !!blocked}
          onClick={() => {
            const fields: Record<string, string | number> = { deal, mine: a, split: split || "talk", meetAt: at! };
            if (full) Object.assign(fields, { need: Number(need), off: Number(off) });
            if (note.trim()) fields.note = note.trim();
            onSubmit({ shop: shop.trim(), fields, needCount: people, leaveAt: cutoff! });
          }}
          className="w-full h-[60px] rounded-full bg-[#FDB801] text-[#10352A] font-black text-[20px] disabled:bg-[#E6EAE4] disabled:text-[#4C6459]"
        >
          {blocked ?? (busy ? "放緊…" : ready ? "搵人一齊買" : "揀完就放得")}
        </button>
        <div className="text-center text-[14px] text-muted-foreground">{mallName ? `${shortMall(mallName)}・優惠以舖頭為準` : "去到商場先放得"}</div>
      </BottomBar>
    </>
  );
}

const inputCls = "w-full h-[54px] rounded-[18px] bg-[#EFF5F1] px-4 text-[18px] font-bold outline-none focus:ring-2 focus:ring-[#094E3C] placeholder:font-medium";

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="bg-card rounded-[26px] p-4 space-y-3.5">
    <h2 className="text-[22px] font-black">{title}</h2>
    {children}
  </div>
);
const Pill = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={`min-h-[50px] px-5 rounded-full text-[17px] font-bold ${on ? "bg-[#094E3C] text-white" : "bg-[#EFF5F1]"}`}>
    {children}
  </button>
);
const Big = ({ on, t, d, onClick }: { on: boolean; t: string; d: string; onClick: () => void }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={`min-h-[68px] rounded-[20px] px-3 py-2 ${on ? "bg-[#094E3C] text-white" : "bg-[#EFF5F1]"}`}>
    <span className="block text-[21px] font-black leading-tight">{t}</span>
    <span className="block text-[14px]">{d}</span>
  </button>
);
const Go = ({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) => (
  <button type="button" disabled={disabled} onClick={onClick} className="w-full h-[52px] rounded-full bg-[#094E3C] text-white text-[18px] font-black disabled:bg-[#E6EAE4] disabled:text-[#4C6459]">
    {children}
  </button>
);
export const Money = ({ label, value, onChange, ph }: { label: string; value: string; onChange: (v: string) => void; ph: string }) => (
  <label className="flex items-center gap-2 h-[60px] rounded-[18px] bg-[#EFF5F1] px-4 text-[22px] font-black">
    {label && <span className="text-[16px] font-bold shrink-0">{label}</span>}$
    <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 5))} placeholder={ph} aria-label={label || "幾錢"} className="flex-1 min-w-0 w-full bg-transparent outline-none placeholder:text-[#8FA399]" />
  </label>
);
