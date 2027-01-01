import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Minus, Plus, ChevronRight } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { BottomSheet } from "@/components/aah/ui";
import { MallPicker } from "@/components/aah/MallPicker";
import { initial, shortMall } from "@/components/aah/Tix";
import { useAahMalls } from "@/lib/aah/malls";
import { useAahState } from "@/lib/aah/store";
import { normalizeCond } from "@/lib/aah/pricing";
import { calcParkingHours } from "@/lib/parking-rules";
import { readTiers, writeTiers, type EditTier } from "@/lib/aah/parkingEdit";
import { fetchLive, type Notice, type Pause } from "@/lib/aah/notices";
import type { AahMall, ScenarioId } from "@/lib/aah/types";

/**
 * 管理員動作：收單、用戶、緊急暫停、公告、換泊車條件、我做過咩。
 * 版面淨係負責撳；權限、紀錄、還原全部喺伺服器（migration 20270102000000）。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
const sb = () => supabase as any;
const KIND: Record<ScenarioId, string> = { parking: "泊車單", dining: "排隊飛", offer: "優惠券", groupbuy: "夾單" };
const WHY: Record<string, string> = { noshow: "失約", prepay: "叫人先俾錢", harass: "騷擾", fake: "假單", scalping: "炒飛", other: "其他" };
const REASONS = ["假單", "炒飛", "騷擾", "其他"];

const ERR: [RegExp, string][] = [
  [/not admin/, "你冇管理權限"],
  [/post expired/, "張單過咗時間，還原唔到"],
  [/post closed/, "張單已經收咗"],
  [/already undone/, "已經還原過"],
  [/cannot pause admin/, "管理員暫停唔到"],
  [/cannot undo|too old/, "呢個還原唔到"],
  [/changed/, "之後有人改過，撳返入嚟再睇"],
  [/bad text/, "字數唔啱"],
  [/schema cache|does not exist|PGRST20/i, "伺服器未更新，遲啲再試"],
  [/Failed to fetch|network/i, "網絡唔穩定，再試"],
];
const errText = (e: any) => {
  const m = String(e?.message ?? e ?? "");
  return ERR.find(([re]) => re.test(m))?.[1] ?? (m || "做唔到，再試");
};
const call = async (fn: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw error;
  return data;
};
const clock = (iso: string) =>
  new Date(iso).toLocaleString("zh-HK", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Hong_Kong" });

/** 提示擺底（唔遮住上面嘅字），永遠得一條 */
export const OPS_TOAST = "ops";
const bar = {
  id: OPS_TOAST,
  position: "bottom-center" as const,
  style: { background: "#10352A", color: "#FFFFFF", border: 0, borderRadius: 31, minHeight: 62, padding: "7px 8px 7px 20px", fontSize: 17, fontWeight: 700 },
  actionButtonStyle: { height: 48, padding: "0 22px", borderRadius: 24, background: "#FEE64E", color: "#10352A", fontSize: 17, fontWeight: 900 },
};
const say = (msg: string, more: object = {}) => toast(msg, { ...bar, duration: 4000, action: undefined, ...more });

/** 做完：彈一條「還原」 */
async function act(msg: string, run: () => Promise<unknown>, after: () => unknown) {
  try {
    const id = await run();
    say(msg, {
      duration: 8000,
      ...(typeof id === "string"
        ? { action: { label: "還原", onClick: () => void undo(id, after) } }
        : {}),
    });
    await after();
    return true;
  } catch (e) {
    say(errText(e));
    return false;
  }
}
async function undo(id: string, after: () => unknown) {
  try {
    await call("aah_admin_undo", { p_action: id });
    say("還原咗");
  } catch (e) {
    say(errText(e));
  }
  await after();
}

function useLoad<T>(fn: () => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await fn());
    } catch (e) {
      setError(errText(e));
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => void load(), [load]);
  return { data, error, load };
}

const Wait = ({ error, retry }: { error: string | null; retry: () => void }) =>
  error ? (
    <button onClick={retry} className="w-full rounded-[22px] bg-card p-6 text-[17px] font-bold">
      {error}
      <span className="block text-[15px] underline mt-1">再試</span>
    </button>
  ) : (
    <div className="py-14 grid place-items-center">
      <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
    </div>
  );
const None = ({ text }: { text: string }) => <div className="rounded-[22px] bg-card p-8 text-center text-[17px] font-bold text-muted-foreground">{text}</div>;
const H = ({ children }: { children: React.ReactNode }) => <h2 className="text-[19px] font-black px-1.5 pt-2">{children}</h2>;

function Pick<T>({ cols = 2, value, onChange, options }: { cols?: 2 | 3; value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className={cols === 3 ? "grid grid-cols-3 gap-2.5" : "grid grid-cols-2 gap-2.5"}>
      {options.map(([v, l], i) => (
        <button
          key={l}
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`min-h-[58px] px-2 rounded-[22px] text-[18px] font-black border-2 ${cols === 2 && i === 0 && options.length % 2 ? "col-span-2" : ""} ${v === value ? "bg-[#094E3C] text-white border-[#094E3C]" : "bg-card border-transparent"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** 確認：講清楚做咩、對邊個；要原因就揀一個 */
function Ask({ open, title, lines, why, ok, onOk, onClose }: { open: boolean; title: string; lines: string[]; why?: boolean; ok: string; onOk: (reason: string) => Promise<unknown>; onClose: () => void }) {
  const [reason, setReason] = useState("假單");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setReason("假單");
  }, [open]);
  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <div className="space-y-4">
        <div className="text-[17px] text-muted-foreground">
          {lines.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
        {why && (
          <div className="grid grid-cols-2 gap-2.5">
            {REASONS.map((r) => (
              <button key={r} aria-pressed={r === reason} onClick={() => setReason(r)} className={`h-[54px] rounded-[20px] text-[17px] font-bold ${r === reason ? "bg-[#094E3C] text-white" : "bg-[#EFF5F1]"}`}>
                {r}
              </button>
            ))}
          </div>
        )}
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onOk(reason);
            setBusy(false);
            onClose();
          }}
          className="w-full h-[60px] rounded-full bg-[#B3261E] text-white text-[20px] font-black disabled:opacity-50"
        >
          {busy ? "做緊…" : ok}
        </button>
        <button onClick={onClose} className="w-full h-12 text-[18px] font-bold">
          唔好
        </button>
      </div>
    </BottomSheet>
  );
}

/** 全港／揀一個商場 */
function Where({ mall, onChange }: { mall: AahMall | null; onChange: (m: AahMall | null) => void }) {
  const { malls } = useAahMalls();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        <button aria-pressed={!mall} onClick={() => onChange(null)} className={`min-h-[58px] rounded-[22px] text-[18px] font-black ${!mall ? "bg-[#094E3C] text-white" : "bg-card"}`}>
          全港
        </button>
        <button aria-pressed={!!mall} onClick={() => setOpen(true)} className={`min-h-[58px] px-2 rounded-[22px] text-[18px] font-black leading-tight ${mall ? "bg-[#094E3C] text-white" : "bg-card"}`}>
          {mall ? shortMall(mall.name) : "揀商場"}
        </button>
      </div>
      <MallPicker open={open} onClose={() => setOpen(false)} malls={malls} hasTest={false} currentVerified={false} onClear={() => setOpen(false)} onPick={(m) => { onChange(m); setOpen(false); }} />
    </>
  );
}

/* ───────── 收單 ───────── */

export function PostsTab() {
  const { data, error, load } = useLoad<any[]>(() => call("aah_admin_posts"), "posts");
  const [ask, setAsk] = useState<any | null>(null);
  if (!data) return <Wait error={error} retry={load} />;
  return (
    <div className="space-y-3" data-testid="ops-posts">
      {data.length === 0 && <None text="而家冇人放緊嘢" />}
      {data.map((p) => {
        const bad = Number(p.reports) > 0;
        return (
          <div key={p.id} className="bg-card rounded-[24px] p-4 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="text-[19px] font-black truncate">
                {p.scenario === "parking" ? "泊車單" : p.shop}
                {p.price != null ? `・$${p.price}` : ""}
              </div>
              <div className="text-[16px] text-muted-foreground truncate">
                {shortMall(p.mall_name)}・{p.author_name ?? "用戶"}
              </div>
              <div className="text-[15px] font-bold" style={{ color: bad ? "#B3261E" : "#14704F" }}>
                {bad ? `有人投訴：${(p.kinds ?? []).map((k: string) => WHY[k] ?? k).join("、")}` : `到 ${clock(p.leave_at).split(" ").pop()}`}
              </div>
            </div>
            <button onClick={() => setAsk(p)} className={`h-[50px] px-5 rounded-full text-[17px] font-black shrink-0 ${bad ? "bg-[#B3261E] text-white" : "bg-[#EFF5F1]"}`}>
              收起
            </button>
          </div>
        );
      })}
      <Ask
        open={!!ask}
        onClose={() => setAsk(null)}
        title="收起呢張單？"
        lines={ask ? [`${ask.scenario === "parking" ? "泊車單" : ask.shop}・${shortMall(ask.mall_name)}`, `${ask.author_name ?? "用戶"}會收到原因`] : []}
        why
        ok="收起"
        onOk={(r) => act("收起咗", () => call("aah_admin_hide_post", { p_post: ask.id, p_reason: r }), load)}
      />
    </div>
  );
}

/* ───────── 用戶 ───────── */

const paused = (u: any) => !!u.banned_until && Date.parse(u.banned_until) > Date.now();

export function UsersOpsTab({ open, setOpen }: { open: string | null; setOpen: (id: string | null) => void }) {
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTyped(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, load } = useLoad<any[]>(() => call("aah_admin_users", { p_q: typed || null }), "u" + typed);
  const [ask, setAsk] = useState<number | "name" | null>(null);
  const u = open ? data?.find((x) => x.id === open) : null;

  if (u) {
    const off = paused(u);
    return (
      <div className="space-y-3" data-testid="ops-user">
        <div className="bg-card rounded-[26px] px-4 py-6 text-center">
          <div className="text-[26px] font-black break-words">{u.nickname}</div>
          <div className="text-[16px] font-bold text-muted-foreground">編號 {u.code}</div>
          {off && (
            <div className="text-[17px] font-bold text-[#B3261E] mt-1">
              暫停到 {clock(u.banned_until)}
              {u.pause_reason ? `・${u.pause_reason}` : ""}
            </div>
          )}
          <div className="grid grid-cols-3 mt-4">
            {(
              [
                ["成功", u.completed],
                ["失約", u.no_shows],
                ["被投訴", u.reports],
              ] as [string, number][]
            ).map(([l, n]) => (
              <div key={l}>
                <div className="text-[30px] font-black leading-tight" style={l !== "成功" && Number(n) > 0 ? { color: "#B3261E" } : undefined}>
                  {n}
                </div>
                <div className="text-[16px]">{l}</div>
              </div>
            ))}
          </div>
        </div>
        {u.is_admin ? (
          <None text="佢係管理員" />
        ) : (
          <>
            {off ? (
              <button onClick={() => void act("解除咗", () => call("aah_admin_unpause_user", { p_user: u.id }), load)} className="w-full h-[60px] rounded-full bg-[#FDB801] text-[20px] font-black">
                解除暫停
              </button>
            ) : (
              <>
                <H>暫停佢</H>
                <div className="grid grid-cols-3 gap-2.5">
                  {[1, 7, 30].map((n) => (
                    <button key={n} onClick={() => setAsk(n)} className="h-[62px] rounded-[22px] bg-card text-[19px] font-black">
                      {n} 日
                    </button>
                  ))}
                </div>
              </>
            )}
            <button onClick={() => setAsk("name")} className="w-full h-14 rounded-[22px] bg-card text-[18px] font-bold">
              重設暱稱
            </button>
          </>
        )}
        <Ask
          open={ask != null}
          onClose={() => setAsk(null)}
          title={ask === "name" ? "重設佢個暱稱？" : `暫停 ${ask} 日？`}
          lines={[`${u.nickname}・編號 ${u.code}`, ask === "name" ? "會變做「用戶」加 4 個字" : "佢會收到原因，可以申訴"]}
          why={ask !== "name"}
          ok={ask === "name" ? "重設" : `暫停 ${ask} 日`}
          onOk={(r) =>
            ask === "name"
              ? act("重設咗暱稱", () => call("aah_admin_reset_name", { p_user: u.id }), load)
              : act(`暫停咗 ${ask} 日`, () => call("aah_admin_pause_user", { p_user: u.id, p_days: ask, p_reason: r }), load)
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="ops-users">
      <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="搵用戶" placeholder="打暱稱或者編號搵" className="w-full h-[54px] rounded-full bg-card px-5 text-[18px] outline-none focus:ring-2 focus:ring-[#094E3C]" />
      {!data && <Wait error={error} retry={load} />}
      {data?.length === 0 && <None text="搵唔到" />}
      {data?.map((x) => {
        const off = paused(x);
        const rp = Number(x.reports);
        return (
          <button key={x.id} onClick={() => setOpen(x.id)} className="w-full bg-card rounded-[24px] px-4 py-3.5 flex items-center gap-3.5 text-left">
            <span className="w-14 h-14 rounded-full grid place-items-center text-[22px] font-black shrink-0" style={{ background: rp || off ? "#F6B7A5" : "#CFE6DA" }}>
              {initial(x.nickname)}
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[19px] font-black truncate">{x.nickname}</span>
              <span className="block text-[15px] font-bold" style={{ color: rp || off ? "#B3261E" : "#14704F" }}>
                {off ? "暫停緊" : rp ? `被投訴 ${rp} 次` : x.completed ? `成功 ${x.completed} 次` : "新用戶"}
                <span className="text-muted-foreground font-medium">・{x.code}</span>
              </span>
            </span>
            <ChevronRight className="w-5 h-5 text-muted-foreground" strokeWidth={2.6} />
          </button>
        );
      })}
    </div>
  );
}

/* ───────── 緊急暫停 ───────── */

export const pauseName = (p: Pause) => `${p.mall_name ? shortMall(p.mall_name) : "全港"}・${p.scenario ? KIND[p.scenario] : "全部"}`;

export function PauseTab() {
  const { data, error, load } = useLoad(fetchLive, "live");
  const [mall, setMall] = useState<AahMall | null>(null);
  const [kind, setKind] = useState<ScenarioId | null>(null);
  const [mins, setMins] = useState<number | null>(60);
  const [ask, setAsk] = useState(false);
  if (!data) return <Wait error={error} retry={load} />;
  const how = mins == null ? "你撳「開返」先開" : `${mins < 60 ? `${mins} 分鐘` : `${mins / 60} 個鐘`}後自動開返`;
  return (
    <div className="space-y-3" data-testid="ops-pause">
      {data.pauses.map((p) => (
        <div key={p.id} className="rounded-[24px] bg-[#B3261E] text-white p-4 space-y-3">
          <div className="text-[19px] font-black">
            暫停緊：{pauseName(p)}
            <span className="block text-[16px] font-bold">{p.until ? `${clock(p.until)} 自動開返` : "你撳先開返"}</span>
          </div>
          <div className="flex gap-2.5">
            <button onClick={() => void act("開返咗", () => call("aah_admin_resume", { p_id: p.id }), load)} className="flex-1 h-[54px] rounded-full bg-[#FDB801] text-[#10352A] text-[18px] font-black">
              開返
            </button>
            {p.until && (
              <button onClick={() => void act("加咗 1 個鐘", () => call("aah_admin_pause_extend", { p_id: p.id, p_minutes: 60 }), load)} className="flex-1 h-[54px] rounded-full bg-white text-[#10352A] text-[18px] font-black">
                加 1 個鐘
              </button>
            )}
          </div>
        </div>
      ))}
      <H>停邊度？</H>
      <Where mall={mall} onChange={setMall} />
      <H>停咩？</H>
      <Pick<ScenarioId | null> value={kind} onChange={setKind} options={[[null, "全部"], ["parking", "泊車單"], ["dining", "排隊飛"], ["offer", "優惠券"], ["groupbuy", "夾單"]]} />
      <H>停幾耐？</H>
      <Pick<number | null> value={mins} onChange={setMins} options={[[30, "30 分鐘"], [60, "1 個鐘"], [180, "3 個鐘"], [null, "我自己開返"]]} />
      <button onClick={() => setAsk(true)} className="w-full h-[66px] rounded-full bg-[#B3261E] text-white text-[21px] font-black !mt-5">
        暫停
      </button>
      <div className="text-[16px] text-muted-foreground text-center">已經約好嘅人唔受影響</div>
      <Ask
        open={ask}
        onClose={() => setAsk(false)}
        title="真係暫停？"
        lines={[`${mall ? shortMall(mall.name) : "全港"}・${kind ? KIND[kind] : "全部"}`, "用家即刻放唔到單", how]}
        ok="暫停"
        onOk={() => act("暫停咗", () => call("aah_admin_pause", { p_mall: mall?.id ?? null, p_scenario: kind, p_minutes: mins }), load)}
      />
    </div>
  );
}

/* ───────── 公告 ───────── */

/** 香港今晚 23:59 */
const tonight = () => {
  const d = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  return Date.parse(`${d}T23:59:59+08:00`);
};

export function NoticeTab() {
  const { data, error, load } = useLoad(fetchLive, "live");
  const [text, setText] = useState("");
  const [mall, setMall] = useState<AahMall | null>(null);
  const [end, setEnd] = useState<"1h" | "tonight" | "3d">("tonight");
  const [busy, setBusy] = useState(false);
  const ok = text.trim().length >= 2;
  if (!data) return <Wait error={error} retry={load} />;
  return (
    <div className="space-y-3" data-testid="ops-notice">
      {data.notices.map((n: Notice) => (
        <div key={n.id} className="bg-card rounded-[24px] p-4 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-[18px] font-black break-words">
              {n.mall_name ? `${shortMall(n.mall_name)}：` : ""}
              {n.text}
            </div>
            <div className="text-[15px] text-muted-foreground">到 {clock(n.until)}</div>
          </div>
          <button onClick={() => void act("收咗", () => call("aah_admin_notice_end", { p_id: n.id }), load)} className="h-[50px] px-5 rounded-full bg-[#EFF5F1] text-[17px] font-black">
            收起
          </button>
        </div>
      ))}
      <div className="text-[16px] text-muted-foreground px-1.5">用家會咁樣見到：</div>
      <div className="bg-[#FEE64E] text-[#10352A] rounded-[20px] px-4 py-4 text-[18px] font-black break-words">
        {mall ? `${shortMall(mall.name)}：` : ""}
        {text.trim() || "…"}
      </div>
      <H>寫咩？</H>
      <input value={text} onChange={(e) => setText(e.target.value.slice(0, 40))} aria-label="公告內容" placeholder="例如：今日換泊車系統故障" className="w-full h-[60px] rounded-[20px] bg-card px-4 text-[18px] outline-none focus:ring-2 focus:ring-[#094E3C]" />
      <H>俾邊個睇？</H>
      <Where mall={mall} onChange={setMall} />
      <H>幾時自動收？</H>
      <Pick cols={3} value={end} onChange={setEnd} options={[["1h", "1 個鐘"], ["tonight", "今晚"], ["3d", "3 日"]]} />
      <button
        disabled={!ok || busy}
        onClick={async () => {
          setBusy(true);
          const at = end === "1h" ? Date.now() + 3600_000 : end === "3d" ? Date.now() + 3 * 86400_000 : Math.max(tonight(), Date.now() + 60_000);
          if (await act("出咗公告", () => call("aah_admin_notice", { p_text: text.trim(), p_mall: mall?.id ?? null, p_until: new Date(at).toISOString() }), load)) setText("");
          setBusy(false);
        }}
        className="w-full h-[62px] rounded-full bg-[#FDB801] text-[21px] font-black !mt-5 disabled:bg-[#E6EAE4] disabled:text-muted-foreground"
      >
        出公告
      </button>
    </div>
  );
}

/* ───────── 換泊車條件 ───────── */

const Step = ({ label, value, onDown, onUp, changed }: { label: string; value: string; onDown: () => void; onUp: () => void; changed: boolean }) => (
  <div className="flex items-center gap-2">
    <button onClick={onDown} aria-label={`${label}減`} className="w-[50px] h-[50px] rounded-full bg-[#EFF5F1] grid place-items-center">
      <Minus className="w-6 h-6" strokeWidth={3} />
    </button>
    <span className="flex-1 text-center text-[24px] font-black" style={changed ? { color: "#B3481F" } : undefined}>
      {value}
    </span>
    <button onClick={onUp} aria-label={`${label}加`} className="w-[50px] h-[50px] rounded-full bg-[#EFF5F1] grid place-items-center">
      <Plus className="w-6 h-6" strokeWidth={3} />
    </button>
  </div>
);

export function MallCondTab() {
  const { malls } = useAahMalls();
  const { user } = useAahState();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [day, setDay] = useState<"wd" | "hd">("wd");
  const [draft, setDraft] = useState<{ wd: string; hd: string }>({ wd: "", hd: "" });
  const [free, setFree] = useState(false);
  const [busy, setBusy] = useState(false);
  const mallId = id ?? user.favMalls?.[0] ?? null;
  const mall = malls.find((m) => m.id === mallId) ?? null;
  const { data: row, error, load } = useLoad<any>(async () => {
    if (!mallId) return {};
    const { data, error: e } = await sb().from("malls").select("id,name,weekday_parking_cond,holiday_parking_cond").eq("id", Number(mallId)).single();
    if (e) throw e;
    setDraft({ wd: data.weekday_parking_cond ?? "", hd: data.holiday_parking_cond ?? "" });
    setFree(false);
    return data;
  }, "m" + mallId);
  const old = { wd: row?.weekday_parking_cond ?? "", hd: row?.holiday_parking_cond ?? "" };
  const cur = draft[day];
  const sameAs = day === "hd" && /^\s*(同(左|上|平日))?\s*$/.test(cur);
  const tiers = useMemo(() => readTiers(cur), [cur]);
  const oldTiers = readTiers(old[day]);
  const dirty = draft.wd.trim() !== old.wd.trim() || draft.hd.trim() !== old.hd.trim();
  const set = (v: string) => setDraft({ ...draft, [day]: v });
  const bump = (i: number, d: Partial<EditTier>) => set(writeTiers(cur, tiers.map((t, k) => (k === i ? { ...t, ...d } : t))));

  const eff = (d: { wd: string; hd: string }) => normalizeCond(day === "hd" && /^\s*(同(左|上|平日))?\s*$/.test(d.hd) ? d.wd : d[day]);
  const samples = useMemo(() => {
    const s = new Set<number>();
    for (const t of [...oldTiers, ...tiers]) {
      s.add(t.amount);
      if (t.each) s.add(t.amount * 3);
    }
    return (s.size ? [...s] : [200, 400, 600]).sort((a, b) => a - b).slice(0, 6);
  }, [cur, row]); // eslint-disable-line react-hooks/exhaustive-deps
  const hrs = (c: string | null, a: number) => calcParkingHours(c, a, { dining: false }).hours;

  async function save() {
    setBusy(true);
    await act(
      `改咗${shortMall(mall?.name)}條件`,
      () =>
        call("aah_admin_save_mall", {
          p_mall: Number(mallId),
          p_weekday: draft.wd,
          p_holiday: draft.hd,
          p_old_weekday: row.weekday_parking_cond,
          p_old_holiday: row.holiday_parking_cond,
        }),
      async () => {
        await load();
        await qc.invalidateQueries();
      },
    );
    setBusy(false);
  }

  return (
    <div className="space-y-3" data-testid="ops-mall">
      <button onClick={() => setOpen(true)} className="w-full min-h-[64px] bg-card rounded-[24px] px-4 flex items-center justify-between gap-3 text-left">
        <span className="text-[20px] font-black">{mall ? shortMall(mall.name) : "揀商場"}</span>
        <span className="text-[16px] font-bold underline shrink-0">{mall ? "轉商場" : "揀"}</span>
      </button>
      <MallPicker open={open} onClose={() => setOpen(false)} malls={malls} hasTest={false} currentVerified={false} onClear={() => setOpen(false)} onPick={(m) => { setId(m.id); setOpen(false); }} />
      {mall && !row?.id && <Wait error={error} retry={load} />}
      {mall && row?.id && (
        <>
          <Pick value={day} onChange={setDay} options={[["wd", "平日"], ["hd", "假日"]]} />
          {sameAs ? (
            <div className="bg-card rounded-[24px] p-5 text-center text-[18px] font-bold">
              同平日一樣
              <button onClick={() => set(draft.wd)} className="block mx-auto mt-2 underline text-[16px]">
                分開改
              </button>
            </div>
          ) : (
            tiers.map((t, i) => (
              <div key={i} className="bg-card rounded-[24px] p-3.5 space-y-2">
                {t.hint && <div className="text-center text-[15px] font-bold text-muted-foreground">{t.hint}</div>}
                <Step label="金額" value={`${t.each ? "每 " : ""}$${t.amount}`} changed={t.amount !== oldTiers[i]?.amount} onDown={() => bump(i, { amount: Math.max(10, t.amount - (t.amount > 100 ? 50 : 10)) })} onUp={() => bump(i, { amount: t.amount + (t.amount >= 100 ? 50 : 10) })} />
                <Step label="鐘數" value={`${t.hours} 個鐘`} changed={t.hours !== oldTiers[i]?.hours} onDown={() => bump(i, { hours: Math.max(0.5, t.hours - 0.5) })} onUp={() => bump(i, { hours: Math.min(24, t.hours + 0.5) })} />
              </div>
            ))
          )}
          {!sameAs &&
            (free || tiers.length === 0 ? (
              <textarea value={cur} onChange={(e) => set(e.target.value.slice(0, 300))} aria-label="全段條件" placeholder="例如：$200=1hr | $400=2hr" className="w-full min-h-28 rounded-[20px] bg-card p-4 text-[17px] outline-none focus:ring-2 focus:ring-[#094E3C]" />
            ) : (
              <button onClick={() => setFree(true)} className="w-full bg-card rounded-[20px] px-4 py-3 text-left text-[15px] text-muted-foreground break-words">
                {cur}
                <span className="block underline font-bold text-foreground mt-1">打字改</span>
              </button>
            ))}
          <div className="bg-[#EFE8D5] rounded-[24px] px-4 py-4">
            <div className="text-[18px] font-black mb-1.5">試計</div>
            {samples.map((a) => {
              const o = hrs(eff(old), a);
              const n = hrs(eff(draft), a);
              return (
                <div key={a} className="flex justify-between text-[18px] py-0.5">
                  <span>${a} 單</span>
                  <b style={o !== n ? { color: "#B3481F" } : undefined}>{o === n ? `${n} 個鐘` : `${o} → ${n} 個鐘`}</b>
                </div>
              );
            })}
          </div>
          <button disabled={!dirty || busy} onClick={() => void save()} className="w-full h-[62px] rounded-full bg-[#FDB801] text-[21px] font-black disabled:bg-[#E6EAE4] disabled:text-muted-foreground">
            {busy ? "儲存緊…" : dirty ? "儲存" : "未有改動"}
          </button>
        </>
      )}
    </div>
  );
}

/* ───────── 我做過咩 ───────── */

const DID: Record<string, string> = {
  post_hide: "收起單",
  post_remove: "移除 post",
  user_pause: "暫停用戶",
  user_unpause: "解除暫停",
  user_rename: "重設暱稱",
  pause_on: "緊急暫停",
  pause_off: "開返",
  notice_on: "出公告",
  notice_off: "收公告",
  mall_cond: "改換泊車條件",
  appeal_approve: "申訴得",
  appeal_reject: "申訴唔得",
  report_warn: "投訴：警告",
  report_ban: "投訴：停 30 日",
  report_dismiss: "投訴唔成立",
  voucher_approve: "批准禮券",
  voucher_reject: "拒絕禮券",
};
const noteText = (r: any) =>
  String(r.note ?? "").replace(/(parking|dining|offer|groupbuy)$/, (k) => KIND[k as ScenarioId]);

export function LogTab() {
  const { data, error, load } = useLoad<any>(async () => {
    const { data: rows, error: e } = await sb().from("aah_admin_actions").select("*").order("created_at", { ascending: false }).limit(200);
    if (e) throw e;
    const ids = [...new Set((rows ?? []).map((r: any) => r.user_id).filter(Boolean))];
    const { data: ps } = ids.length ? await sb().from("aah_profiles").select("id,nickname").in("id", ids) : { data: [] };
    return { rows: rows ?? [], names: new Map((ps ?? []).map((p: any) => [p.id, p.nickname])) };
  }, "log");
  const [busy, setBusy] = useState<string | null>(null);
  if (!data) return <Wait error={error} retry={load} />;
  return (
    <div className="space-y-3" data-testid="ops-log">
      {data.rows.length === 0 && <None text="未做過嘢" />}
      {data.rows.map((r: any) => {
        const can = r.undo && !r.undone_at && Date.now() - Date.parse(r.created_at) < 7 * 86400_000;
        return (
          <div key={r.id} className="bg-card rounded-[24px] p-4 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="text-[18px] font-black break-words">
                {DID[r.action] ?? r.action}
                {data.names.get(r.user_id) ? `：${data.names.get(r.user_id)}` : ""}
              </div>
              {r.note && <div className="text-[16px] break-words">{noteText(r)}</div>}
              <div className="text-[15px] text-muted-foreground">
                {clock(r.created_at)}
                {r.undone_at ? "・還原咗" : ""}
              </div>
            </div>
            {can && (
              <button
                disabled={busy === r.id}
                onClick={async () => {
                  setBusy(r.id);
                  await undo(r.id, load);
                  setBusy(null);
                }}
                className="h-[50px] px-5 rounded-full bg-[#FEE64E] text-[17px] font-black shrink-0 disabled:opacity-50"
              >
                還原
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
