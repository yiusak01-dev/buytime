import { realSaving } from "@/lib/aah/entry";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { LiveDot } from "./CatIcon";
import { dealText } from "./FeedRow";
import { fmtClock } from "@/lib/aah/geo";
import { postSaving } from "./PostCard";
import { getRules } from "@/lib/aah/store";
import { postPriceCheck } from "@/lib/aah/rules";
import { stampName } from "@/lib/aah/stamps";
import type { AahMall, Post } from "@/lib/aah/types";

/**
 * 「張卡本身就係件嘢」：泊車單＝鋸齒邊單據、排隊飛＝有缺口、優惠券＝撕口、夾單＝兩半。
 * 搵、詳情、放 共用同一套樣，唔使讀類別名都認得。
 */

/** 商場短名：「青衣城 (Maritime Square)」→「青衣城」；英文名統一寫法 */
export function shortMall(name: string | null | undefined): string {
  const s = (name ?? "").replace(/\s*[（(].*$/, "").trim();
  return s === "apm" ? "APM" : s;
}

/** 頭像字：中文名用最後一個字，英文名用第一個字母 */
export function initial(name: string | null | undefined): string {
  const s = (name ?? "").trim();
  if (!s) return "?";
  const chars = [...s];
  return /[\u3400-\u9fff]/.test(chars[chars.length - 1])
    ? chars[chars.length - 1]
    : chars[0].toUpperCase();
}

const ZIG =
  "M0 0h2l10 8.7-10 8.6 10 8.7-10 8.7 10 8.6-10 8.7 10 8.7-10 8.6 10 8.7-10 8.7 10 8.6-10 8.7H0z";
const NOTCH = "M0 0h8v40a12 12 0 0 0 0 24v40H0z";
const PERF = "M0 0h6v8h4v8H6v8h4v8H6v8h4v8H6v8h4v8H6v8h4v8H6v8h4v8H6v8H0z";
const KNOB = "M0 0h2v36a16 16 0 0 1 0 32v36H0z";

const LOOK = {
  parking: { stub: "#094E3C", ink: "#FFFFFF", edge: ZIG, edgeFill: "#094E3C" },
  dining: { stub: "#FEE64E", ink: "#10352A", edge: NOTCH, edgeFill: "#FEE64E" },
  offer: { stub: "#BFE3D0", ink: "#10352A", edge: PERF, edgeFill: "#BFE3D0" },
  groupbuy: { stub: "#CFE6DA", ink: "#10352A", edge: KNOB, edgeFill: "#FDB801" },
} as const;

export type Tix = {
  /** 大字 */
  big: string;
  /** 大字下面（列表用，短） */
  unit: string;
  /** 大字下面（詳情用） */
  long: string;
  /** 列表標題 */
  title: string;
  /** 列表第二行 */
  price: string;
  /** 列表第三行：點解要撳入去 */
  hook: string;
  /** 詳情主角 */
  heroLabel: string;
  hero: string;
};

function money(p: Post): string {
  if (p.price == null) return "";
  return p.price === 0 ? "免費" : `$${p.price}`;
}

/** 夾單仲爭幾多個人 */
export function groupLeft(p: Post): number {
  if (!p.needCount) return 0;
  return Math.max(0, p.needCount - p.interests.filter((i) => i.status === "accepted").length);
}

export function tixOf(post: Post, mall: AahMall | undefined, now: number): Tix {
  const f = post.fields;
  const saving = postSaving(post, mall, now);
  const save = saving != null && saving > 0 ? saving : null;
  switch (post.scenario) {
    case "parking": {
      if (post.direction === "want")
        return {
          big: String(f.hours ?? "?"),
          unit: "個鐘",
          long: "想要泊車單",
          title: "想要泊車單",
          price: money(post),
          hook: "",
          heroLabel: "願意俾",
          hero: money(post),
        };
      if (f.fragment)
        return {
          big: `$${f.receiptAmount}`,
          unit: "未夠數",
          long: "未夠數，要加埋其他單",
          title: "未夠數單",
          price: money(post),
          hook: `仲差 $${f.shortBy}`,
          heroLabel: "仲差",
          hero: `$${f.shortBy}`,
        };
      const h = Number(f.hours ?? 0);
      const real = realSaving(post, mall, now);
      return {
        big: h ? String(h) : `$${f.receiptAmount}`,
        unit: h ? "個鐘泊車" : "消費單",
        long: h ? "個鐘泊車" : "商場消費單",
        title: "泊車單",
        price: money(post),
        hook: real != null ? (real > 0 ? `你實慳 $${real}` : "你唔抵") : save ? `最多慳 $${save}` : "",
        heroLabel: save ? "最多慳" : "你俾",
        hero: save ? `$${save}` : money(post),
      };
    }
    case "dining":
      return {
        big: String(f.queueNo ?? "飛"),
        unit: `${f.partySize ?? "?"} 位`,
        long: `${post.shop}・${f.partySize ?? "?"} 位`,
        title: post.shop,
        price: money(post),
        hook: f.calling ? `叫到 ${f.calling}` : "",
        heroLabel: f.calling ? "而家叫到" : "你俾",
        hero: f.calling ? String(f.calling) : money(post),
      };
    case "offer":
      return {
        big: f.faceValue ? `$${f.faceValue}` : "券",
        unit: "優惠券",
        long: `${post.shop} ${f.title ?? ""}`.trim(),
        title: post.shop,
        price: money(post),
        hook: save ? `慳 $${save}` : String(f.title ?? ""),
        heroLabel: save ? "慳" : "你俾",
        hero: save ? `$${save}` : money(post),
      };
    case "groupbuy": {
      const left = groupLeft(post);
      return {
        big: left > 0 ? `+${left}` : "齊",
        unit: "夾單",
        long: `${post.shop} ${dealText(f)}`.trim(),
        title: f.note ? `${post.shop} ${f.note}` : post.shop,
        price: dealText(f) || "一齊夾",
        hook: left > 0 ? `${f.meetAt ? `${fmtClock(Number(f.meetAt))} 見・` : ""}仲欠 ${left} 人${f.deal === "滿額減" && Number(f.need) > Number(f.mine) ? `・差 $${Number(f.need) - Number(f.mine)}` : ""}` : "人齊",
        heroLabel: left > 0 ? "仲爭" : "",
        hero: left > 0 ? `${left} 個人` : "人齊",
      };
    }
  }
}

const bigSize = (s: string) => (s.length <= 2 ? 48 : s.length <= 4 ? 34 : s.length <= 6 ? 25 : 19);

/** 列表一張卡：成張都撳得，入詳情先有黃掣 */
export function TicketCard({
  post,
  mall,
  now,
  meId,
  where,
}: {
  post: Post;
  mall?: AahMall;
  now: number;
  meId: string;
  /** 其他商場：寫喺邊 */
  where?: string;
}) {
  const k = LOOK[post.scenario];
  const t = tixOf(post, mall, now);
  const mine = post.interests.find((i) => i.userId === meId);
  const own = post.authorId === meId;
  const pinned = (post.pinnedUntil ?? 0) > now;
  const fresh = now - post.createdAt < 3 * 60000;
  const lv = postPriceCheck(post, getRules(), mall, now)?.level;
  const over = lv !== undefined && lv !== "ok";
  const matched = mine?.status === "accepted" && post.matchId;

  const note = own
    ? `你放嘅・${fmtClock(post.leaveAt)} 落架`
    : matched
      ? "去見面"
      : mine?.status === "pending"
        ? "等緊佢揀"
        : mine?.status === "declined"
          ? "俾咗人"
          : null;

  const body = (
    <>
      <span
        className="relative w-[112px] shrink-0 flex flex-col items-center justify-center overflow-hidden"
        style={{ background: k.stub, color: k.ink }}
      >
        {post.scenario === "groupbuy" && (
          <span className="absolute inset-y-0 right-0 left-1/2 bg-[#FDB801]" />
        )}
        <span
          className="relative font-black leading-none whitespace-nowrap"
          style={{ fontSize: bigSize(t.big) }}
        >
          {t.big}
        </span>
        <span className="relative text-[14px] font-bold mt-1.5 whitespace-nowrap">{t.unit}</span>
      </span>
      <svg
        width="16"
        height="104"
        viewBox="0 0 16 104"
        className="shrink-0 block"
        aria-hidden="true"
      >
        <path d={k.edge} fill={k.edgeFill} />
      </svg>
      <span className="flex-1 min-w-0 flex flex-col justify-center gap-0.5 pl-2">
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="text-[17px] font-black truncate">{t.title}</span>
          {pinned ? <Tag>置頂</Tag> : fresh && !note ? <Tag>啱啱放</Tag> : null}
        </span>
        <span className="text-[21px] font-black leading-tight truncate">{t.price}</span>
        <span className="text-[14px] font-bold text-[#14704F] truncate">
          {note ? (
            <span className="inline-flex items-center gap-1.5">
              {mine?.status === "pending" && <LiveDot />}
              {note}
            </span>
          ) : (
            [over ? "高過參考價" : t.hook, where].filter(Boolean).join("・")
          )}
        </span>
      </span>
      <ChevronRight
        className="w-5 h-5 shrink-0 self-center mr-3 text-[#7E9188]"
        strokeWidth={2.6}
      />
    </>
  );
  const cls =
    "flex h-[104px] rounded-[22px] bg-card overflow-hidden shadow-[var(--shadow-card)] active:scale-[0.98] transition-transform bz-slide";
  return matched ? (
    <Link
      to="/match/$matchId"
      params={{ matchId: post.matchId! }}
      className={cls}
      data-testid="feed-row"
    >
      {body}
    </Link>
  ) : (
    <Link to="/post/$postId" params={{ postId: post.id }} className={cls} data-testid="feed-row">
      {body}
    </Link>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="text-[12px] font-black px-1.5 py-0.5 rounded-full bg-[#FEE64E] text-[#10352A] shrink-0">
      {children}
    </span>
  );
}

/** 詳情頂部：成張單／飛咁大 */
export function TicketHero({ post, mall, now }: { post: Post; mall?: AahMall; now: number }) {
  const k = LOOK[post.scenario];
  const t = tixOf(post, mall, now);
  return (
    <div data-testid="ticket-hero">
      <div
        className="relative overflow-hidden rounded-t-[26px] px-5 pt-6 pb-5 text-center"
        style={{ background: k.stub, color: k.ink }}
      >
        {post.scenario === "groupbuy" && (
          <span className="absolute inset-y-0 right-0 left-1/2 bg-[#FDB801]" />
        )}
        <div
          className="relative font-black leading-none"
          style={{ fontSize: t.big.length <= 2 ? 84 : t.big.length <= 4 ? 64 : 42 }}
        >
          {t.big}
        </div>
        <div className="relative text-[20px] font-black mt-2 leading-snug break-words">
          {t.long}
        </div>
      </div>
      <div className="bg-card px-5 pt-4 pb-3 text-center">
        {t.heroLabel && (
          <div className="text-[15px] font-bold text-muted-foreground">{t.heroLabel}</div>
        )}
        <div className="text-[50px] font-black leading-[1.05] text-[#14704F]">{t.hero}</div>
      </div>
      <svg
        viewBox="0 0 320 12"
        preserveAspectRatio="none"
        className="block w-full h-3"
        aria-hidden="true"
      >
        <path
          d={`M0 0h320v1${Array.from({ length: 20 }, () => "l-8 10-8-10").join("")}z`}
          fill="#FFFFFF"
        />
      </svg>
    </div>
  );
}

export const PinArt = ({ size = 32 }: { size?: number }) => (
  <svg width={size * 0.8} height={size} viewBox="0 0 16 20" aria-hidden="true" className="shrink-0">
    <path d="M8 20C2 12 0 10 0 7a8 8 0 0 1 16 0c0 3-2 5-8 13z" fill="#E2573B" />
    <circle cx="8" cy="7" r="3" fill="#FFFFFF" />
  </svg>
);
export const ClockArt = ({ size = 32, on = true }: { size?: number; on?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
    <circle cx="16" cy="16" r="15" fill={on ? "#FEE64E" : "#2C7B64"} />
    <path
      d="M16 8v9l6 3"
      fill="none"
      stroke="#094E3C"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
const CashArt = () => (
  <svg width="36" height="32" viewBox="0 0 36 32" aria-hidden="true">
    <rect x="1" y="5" width="34" height="22" rx="5" fill="#14704F" />
    <circle cx="18" cy="16" r="7" fill="#FFFFFF" />
    <text x="18" y="20.5" textAnchor="middle" fontSize="12" fontWeight="800" fill="#14704F">
      $
    </text>
  </svg>
);

/** 喺邊、幾點前、點俾：三幅細圖 */
export function FactRow({ place, until, pay }: { place: string; until: string; pay?: string }) {
  const cell =
    "flex flex-col items-center gap-1.5 text-center text-[15px] font-bold leading-tight min-w-0";
  return (
    <div className={`grid gap-2 ${pay ? "grid-cols-3" : "grid-cols-2"}`}>
      <div className={cell}>
        <PinArt />
        {place}
      </div>
      <div className={cell}>
        <ClockArt />
        {until}
      </div>
      {pay && (
        <div className={cell}>
          <CashArt />
          {pay}
        </div>
      )}
    </div>
  );
}

/** 三步：一齊去 → 換泊車 → 先俾錢 */
export function StepStrip({ steps }: { steps: string[] }) {
  return (
    <div className="bg-[#EFE8D5] rounded-[20px] px-2 py-4 flex items-center justify-between text-[17px] font-black text-center">
      {steps.map((s, i) => (
        <span key={s} className="contents">
          {i > 0 && (
            <svg width="20" height="14" viewBox="0 0 20 14" aria-hidden="true" className="shrink-0">
              <path
                d="M1 7h16M12 2l5 5-5 5"
                fill="none"
                stroke="#4C6459"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
          <span className="flex-1">{s}</span>
        </span>
      ))}
    </div>
  );
}

export function stepsFor(p: Pick<Post, "scenario" | "direction" | "price">): string[] {
  if (p.scenario === "groupbuy") return ["見面", "一齊買", "各自俾"];
  const free = !p.price;
  if (p.scenario === "parking") return ["一齊去", "換泊車", free ? "完成" : "先俾錢"];
  return ["見面", p.scenario === "dining" ? "攞飛" : "攞券", free ? "完成" : "先俾錢"];
}

/** 圓形頭像 */
export function Face({
  name,
  me,
  size = 56,
  className = "",
}: {
  name: string;
  me?: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`grid place-items-center rounded-full font-black shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: me ? "#FDB801" : "#094E3C",
        color: me ? "#10352A" : "#FFFFFF",
      }}
    >
      {me ? "你" : initial(name)}
    </span>
  );
}

/** 見面圖：撳「我到咗」先行去地點（唔係追蹤，冇估對方喺邊） */
export function MeetMap({
  meArrived,
  others,
  children,
}: {
  meArrived: boolean;
  others: { userId: string; name: string; arrived: boolean }[];
  children?: ReactNode;
}) {
  return (
    <div
      className="relative h-[330px] bg-[#CFE6DA] overflow-hidden rounded-b-[34px]"
      role="img"
      aria-label={`你${meArrived ? "到咗" : "未到"}；${others.map((o) => `${o.name}${o.arrived ? "到咗" : "未到"}`).join("；")}`}
    >
      <svg
        viewBox="0 0 390 330"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        <g fill="#B9D9C9">
          <rect x="-70" y="-30" width="190" height="140" rx="26" />
          <rect x="268" y="-30" width="200" height="130" rx="26" />
          <rect x="150" y="-40" width="86" height="76" rx="22" />
          <rect x="92" y="284" width="206" height="90" rx="26" />
        </g>
        <path
          d="M58 246C110 246 120 190 195 190S280 246 332 246"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="30"
          strokeLinecap="round"
        />
        <path
          d="M58 246C110 246 120 190 195 190S280 246 332 246"
          fill="none"
          stroke="#8DB9A4"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="2 13"
        />
        <ellipse cx="195" cy="190" rx="62" ry="22" fill="#FEE64E" />
        <path d="M195 172c-27-35-39-50-39-70a39 39 0 0 1 78 0c0 20-12 35-39 70z" fill="#E2573B" />
        <circle cx="195" cy="102" r="16" fill="#FFFFFF" />
      </svg>
      <div className="absolute left-1/2 top-0 w-[390px] h-full -translate-x-1/2">
        <div
          className="bz-walk absolute left-[26px] top-[214px]"
          style={{ transform: meArrived ? "translate(88px,-56px)" : "none" }}
        >
          <Face name="你" me size={62} className="border-4 border-white" />
        </div>
        {others.slice(0, 3).map((o, i) => (
          <div
            key={o.userId}
            className="bz-walk absolute right-[26px]"
            style={{
              top: 214 - i * 30,
              transform: o.arrived ? `translate(${-88 + i * 26}px,${-56 + i * 30}px)` : "none",
            }}
          >
            <Face name={o.name} size={62} className="border-4 border-white" />
          </div>
        ))}
      </div>
      {children}
    </div>
  );
}

/** 等人：由一個圈慢慢散開 */
export function Radar({ who }: { who?: string }) {
  return (
    <div className="relative w-[240px] h-[240px] mx-auto" aria-hidden="true">
      <span className="bz-ring absolute inset-0 rounded-full bg-[#1C6350]" />
      <span className="absolute inset-[38px] rounded-full bg-[#2C7B64]" />
      <span className="absolute inset-[78px] rounded-full bg-[#FEE64E] text-[#094E3C] grid place-items-center text-[30px] font-black">
        {who ? initial(who) : "你"}
      </span>
      {who && (
        <span className="absolute left-3 bottom-7 w-14 h-14 rounded-full bg-[#FDB801] text-[#094E3C] grid place-items-center text-[20px] font-black">
          你
        </span>
      )}
    </div>
  );
}

/** 印花級數：1 銅、5 銀、10 金 */
export function stampTier(n: number): { name: string; color: string; next: number | null } {
  if (n >= 10) return { name: "金印", color: "#A87400", next: null };
  if (n >= 5) return { name: "銀印", color: "#5F6F7A", next: 10 };
  return { name: "銅印", color: "#B3481F", next: 5 };
}

/** 印花入面個名：長就分兩行，唔好淨係跌一個字落第二行 */
function stampLines(s: string): string[] {
  if (/^[\x20-\x7e]+$/.test(s)) return s.length > 7 && s.includes(" ") ? splitMid(s) : [s];
  if (s.includes(" ")) {
    const [a, ...r] = s.split(" ");
    return [a, r.join(" ")];
  }
  const m = s.match(/^(.{2,})(廣場|商場|中心|超級城|天地|千色匯|第一城)$/);
  if (m && s.length >= 4) return [m[1], m[2]];
  return s.length > 4
    ? [s.slice(0, Math.ceil(s.length / 2)), s.slice(Math.ceil(s.length / 2))]
    : [s];
}
function splitMid(s: string): string[] {
  const w = s.split(" ");
  const k = Math.ceil(w.length / 2);
  return [w.slice(0, k).join(" "), w.slice(k).join(" ")];
}

export function Stamp({
  name,
  count,
  size = 94,
  pop,
  here,
}: {
  name: string;
  count: number;
  size?: number;
  pop?: boolean;
  /** 你而家喺呢個商場、未儲到 */
  here?: boolean;
}) {
  const s = stampName(name);
  const lines = stampLines(s);
  const wide = (l: string) => [...l].reduce((a, c) => a + (c < "\x7f" ? 0.64 : 1), 0);
  const fs = Math.max(
    size * 0.115,
    Math.min(size * 0.23, (size * 0.68) / Math.max(...lines.map(wide))),
  );
  const t = stampTier(count);
  const got = count > 0;
  const color = got ? t.color : here ? "#14704F" : "#5A7066";
  return (
    <span
      className={`rounded-full flex flex-col items-center justify-center text-center font-black shrink-0 ${pop ? "bz-stamp" : got ? "-rotate-[8deg]" : ""}`}
      style={{
        width: size,
        height: size,
        color,
        border: got
          ? `${size > 120 ? 7 : 5}px solid ${color}`
          : `3px dashed ${here ? "#14704F" : "#A9B8B0"}`,
        background: !got
          ? here
            ? "#EFF5F1"
            : undefined
          : count >= 10
            ? "#FFF6CC"
            : count >= 5
              ? "#EEF2F4"
              : "#FFFFFF",
      }}
      aria-label={got ? `${s}，${t.name}，${count} 次` : `${s}，未儲到`}
    >
      {here && !got && <span style={{ fontSize: 13 }}>你喺度</span>}
      <span style={{ fontSize: here && !got ? fs * 0.86 : fs, lineHeight: 1.12 }}>
        {lines.map((l) => (
          <span key={l} className="block whitespace-nowrap">
            {l}
          </span>
        ))}
      </span>
      {got && <span style={{ fontSize: size > 120 ? 17 : 13, marginTop: 1 }}>{count} 次</span>}
    </span>
  );
}

const BURST = `M${Array.from({ length: 48 }, (_, i) => {
  const r = i % 2 ? 108 : 122;
  const a = (i * Math.PI) / 24;
  return `${(125 + r * Math.cos(a)).toFixed(1)} ${(125 + r * Math.sin(a)).toFixed(1)}`;
}).join("L")}Z`;

/** 隱藏地區印：儲齊一區先見到 */
export function Seal({
  district,
  malls,
  size = 250,
  pop,
}: {
  district: string;
  malls: number;
  size?: number;
  pop?: boolean;
}) {
  const title = `${district}通`;
  return (
    <span
      className={`relative grid place-items-center shrink-0 ${pop ? "bz-stamp" : "-rotate-[8deg]"}`}
      style={{ width: size, height: size, animationDelay: pop ? "0s" : undefined }}
    >
      <svg viewBox="0 0 250 250" className="absolute inset-0 w-full h-full" aria-hidden="true">
        <path d={BURST} fill="#094E3C" />
        <circle cx="125" cy="125" r="91" fill="none" stroke="#FEE64E" strokeWidth="4" />
      </svg>
      <span className="relative text-[#FEE64E] text-center font-black">
        <span
          className="block leading-tight whitespace-nowrap"
          style={{ fontSize: size * Math.min(0.17, 0.62 / title.length) }}
        >
          {title}
        </span>
        {size > 120 && <span style={{ fontSize: size * 0.07 }}>{malls} 個商場</span>}
      </span>
    </span>
  );
}

/** 「放」四幅大圖 */
export const GiveArt = {
  parking: (
    <svg width="96" height="104" viewBox="0 0 104 112" aria-hidden="true">
      <path d="M16 4h72v104l-9-8-9 8-9-8-9 8-9-8-9 8-9-8-9 8z" fill="#FFFFFF" />
      <circle cx="52" cy="42" r="24" fill="#FDB801" />
      <text x="52" y="53" textAnchor="middle" fontSize="32" fontWeight="800" fill="#094E3C">
        P
      </text>
      <path d="M32 80h40" stroke="#B9D9C9" strokeWidth="7" strokeLinecap="round" />
    </svg>
  ),
  dining: (
    <svg width="116" height="104" viewBox="0 0 124 112" aria-hidden="true">
      <g transform="rotate(-8 62 58)">
        <path d="M8 26h108v22a10 10 0 0 0 0 20v22H8V68a10 10 0 0 0 0-20z" fill="#094E3C" />
        <text x="62" y="70" textAnchor="middle" fontSize="33" fontWeight="800" fill="#FFFFFF">
          A38
        </text>
      </g>
    </svg>
  ),
  offer: (
    <svg width="116" height="104" viewBox="0 0 124 112" aria-hidden="true">
      <rect x="8" y="26" width="108" height="64" rx="12" fill="#FFFFFF" />
      <path d="M44 28v60" stroke="#14704F" strokeWidth="4" strokeDasharray="7 7" />
      <text x="80" y="69" textAnchor="middle" fontSize="32" fontWeight="800" fill="#094E3C">
        $50
      </text>
      <circle cx="26" cy="58" r="9" fill="#FDB801" />
    </svg>
  ),
  groupbuy: (
    <svg width="116" height="104" viewBox="0 0 124 112" aria-hidden="true">
      <path
        d="M12 20h40v24a13 13 0 1 1 0 26v24H12a8 8 0 0 1-8-8V28a8 8 0 0 1 8-8z"
        fill="#094E3C"
      />
      <path d="M76 20h36a8 8 0 0 1 8 8v58a8 8 0 0 1-8 8H76V72a15 15 0 0 0 0-30z" fill="#FDB801" />
    </svg>
  ),
};

/** 收埋嘅一行：想知先撳開 */
export function Fold({
  title,
  children,
  testid,
  right,
  open,
}: {
  open?: boolean;
  title: ReactNode;
  children: ReactNode;
  testid?: string;
  right?: ReactNode;
}) {
  return (
    <details
      className="bg-card rounded-[20px] group shadow-[var(--shadow-card)]"
      data-testid={testid}
      open={open}
    >
      <summary className="cursor-pointer list-none min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-[17px] font-bold [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">{title}</span>
        <span className="flex items-center gap-2 shrink-0 text-[15px] text-muted-foreground">
          {right}
          <ChevronRight
            className="w-5 h-5 transition-transform group-open:rotate-90"
            strokeWidth={2.6}
          />
        </span>
      </summary>
      <div className="px-4 pb-4 space-y-3">{children}</div>
    </details>
  );
}
