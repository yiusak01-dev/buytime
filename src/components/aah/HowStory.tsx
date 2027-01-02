import { useState } from "react";
import type { ScenarioId } from "@/lib/aah/types";

/**
 * 圖解「點玩」：三格漫畫。黃色衫 = 放嘅人，綠色衫 = 要嘅人；「你」寫喺自己嗰個身上。
 * 圖係自己畫嘅 SVG，冇用相，唔使落網。
 */
export type StoryRole = "give" | "take";

const Y = "#FDB801";
const S = "#FEE64E";
const INK = "#10352A";
const G = "#094E3C";
const MINT = "#CFE6DA";
const SUN = "#FFF3C4";
const T = `font-family="inherit" font-weight="800"`;

const person = (x: number, y: number, c: string, hair: string, word: string, arm?: [number, number]) =>
  `<rect x="${x - 6}" y="${y + 28}" width="12" height="18" fill="#E9B48C"/><path d="M${x - 27} ${y + 98}v-30c0-36 54-36 54 0v30z" fill="${c}"/><text x="${x}" y="${y + 82}" text-anchor="middle" font-size="19" fill="${c === Y ? INK : "#FFFFFF"}" ${T}>${word}</text><circle cx="${x}" cy="${y + 16}" r="19" fill="#F7C9A4"/><path d="M${x - 20} ${y + 15}c-2-28 42-28 40 0c-9-3-14-8-17-12c-6 7-14 11-23 12z" fill="${hair}"/><circle cx="${x - 6}" cy="${y + 19}" r="2.2" fill="${INK}"/><circle cx="${x + 6}" cy="${y + 19}" r="2.2" fill="${INK}"/><path d="M${x - 5} ${y + 26}q5 4 10 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>${
    arm
      ? `<path d="M${x} ${y + 46}L${x + arm[0]} ${y + arm[1]}" stroke="${c}" stroke-width="13" stroke-linecap="round"/><circle cx="${x + arm[0]}" cy="${y + arm[1]}" r="8" fill="#F7C9A4"/>`
      : ""
  }`;
const bub = (x: number, w: number, t: string, tail: "l" | "r" = "l") => {
  const y = -9;
  const tx = tail === "l" ? x + 26 : x + w - 26;
  return `<rect x="${x}" y="${y}" width="${w}" height="36" rx="18" fill="#FFF" stroke="${INK}" stroke-width="2.5"/><path d="M${tx - 7} ${y + 34.5}l7 11 7-11z" fill="#FFF" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><rect x="${tx - 6}" y="${y + 31}" width="12" height="4" fill="#FFF"/><text x="${x + w / 2}" y="${y + 24}" text-anchor="middle" font-size="17" fill="${INK}" ${T}>${t}</text>`;
};
const receipt = (x: number, y: number, t: string, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0h46v58l-7.7-6-7.6 6-7.7-6-7.7 6-7.6-6L0 58z" fill="#FFF" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M9 13h28M9 22h18" stroke="#9DB3A8" stroke-width="3.5" stroke-linecap="round"/><text x="23" y="42" text-anchor="middle" font-size="14" fill="${INK}" ${T}>${t}</text></g>`;
const ticket = (x: number, y: number, t: string, c = S, w = 62) =>
  `<path d="M${x} ${y + 6}a6 6 0 0 1 6-6h${w - 12}a6 6 0 0 1 6 6v7a7 7 0 0 0 0 14v7a6 6 0 0 1-6 6h-${w - 12}a6 6 0 0 1-6-6v-7a7 7 0 0 0 0-14z" fill="${c}" stroke="${INK}" stroke-width="2.5"/><text x="${x + w / 2}" y="${y + 26}" text-anchor="middle" font-size="17" fill="${INK}" ${T}>${t}</text>`;
const car = (x: number, y: number) =>
  `<path d="M${x} ${y + 32}c0-9 5-12 13-13l12-15c3-3 6-4 10-4h28c5 0 8 2 11 6l9 13c10 1 14 5 14 14v9H${x}z" fill="#E2573B"/><path d="M${x + 30} ${y + 18}l8-11h13v11zM${x + 56} ${y + 18}V${y + 7}h9l8 11z" fill="#FFF"/><circle cx="${x + 23}" cy="${y + 42}" r="10" fill="${INK}"/><circle cx="${x + 23}" cy="${y + 42}" r="4" fill="#FFF"/><circle cx="${x + 75}" cy="${y + 42}" r="10" fill="${INK}"/><circle cx="${x + 75}" cy="${y + 42}" r="4" fill="#FFF"/>`;
const tee = (x: number, y: number, c: string, t = "") =>
  `<path d="M${x + 12} ${y}l-14 11 7 12 6-4v31h32V${y + 19}l6 4 7-12-14-11c-5 7-25 7-30 0z" fill="${c}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><text x="${x + 27}" y="${y + 40}" text-anchor="middle" font-size="12" fill="${INK}" ${T}>${t}</text>`;
const coin = (x: number, y: number, t: string, r = 23, fs = 16) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${Y}" stroke="${INK}" stroke-width="2.5"/><text x="${x}" y="${y + fs * 0.36}" text-anchor="middle" font-size="${fs}" fill="${INK}" ${T}>${t}</text>`;
const tick = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="15" fill="#14704F" stroke="#FFF" stroke-width="3"/><path d="M${x - 6} ${y}l5 5 8-9" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const arrow = (x1: number, y: number, x2: number) => {
  const d = x2 > x1 ? 8 : -8;
  return `<path d="M${x1} ${y}H${x2}M${x2 - d} ${y - 8}L${x2} ${y}L${x2 - d} ${y + 8}" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
};
const sign = (x: number, y: number, w: number, t: string, c = G) =>
  `<rect x="${x}" y="${y}" width="${w}" height="30" rx="8" fill="${c}"/><text x="${x + w / 2}" y="${y + 21}" text-anchor="middle" font-size="16" fill="#FFF" ${T}>${t}</text>`;
const staff = (x: number, y: number) =>
  `<path d="M${x - 22} ${y + 70}c0-48 44-48 44 0z" fill="#FFF" stroke="${INK}" stroke-width="2.5"/><circle cx="${x}" cy="${y + 12}" r="16" fill="#F7C9A4"/><path d="M${x - 17} ${y + 9}c0-22 34-22 34 0z" fill="${G}"/><circle cx="${x - 5}" cy="${y + 15}" r="2" fill="${INK}"/><circle cx="${x + 5}" cy="${y + 15}" r="2" fill="${INK}"/>`;
const desk = (x: number, y: number, w: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${138 - y}" rx="6" fill="${G}"/><rect x="${x - 5}" y="${y - 7}" width="${w + 10}" height="11" rx="5" fill="${MINT}"/>`;
const shopFront = (c: string, roof: string) =>
  `<rect x="214" y="40" width="96" height="98" rx="6" fill="${c}"/><rect x="226" y="66" width="34" height="42" rx="4" fill="#FFF5E6"/><rect x="268" y="66" width="30" height="72" rx="4" fill="#FFF5E6"/><path d="M206 36h112v16q-14 12-28 0q-14 12-28 0q-14 12-28 0q-14 12-28 0z" fill="${roof}" stroke="${INK}" stroke-width="2.5"/>`;

type Panel = { t: string; d: string; bg: string; art: string };

function panels(id: ScenarioId, role: StoryRole): { p: Panel[]; win: [string, string] } {
  const gw = role === "give" ? "你" : "佢";
  const tw = role === "give" ? "佢" : "你";
  const A = (x: number, arm?: [number, number]) => person(x, 42, Y, "#5B3A1E", gw, arm);
  const B = (x: number) => person(x, 42, "#1E7A5E", "#22211F", tw);
  // 贏咩：自己嗰個排先
  const win = (g: string, t: string): [string, string] => (role === "give" ? [`你${g}`, `佢${t}`] : [`你${t}`, `佢${g}`]);
  const pay = (v: string) => coin(122, 72, v) + arrow(112, 106, 84);
  if (id === "parking")
    return {
      p: [
        { t: `${gw}有單，${tw}揸車`, d: role === "give" ? "張單換到免費泊車，但你冇車" : "佢張單換到免費泊車，但佢冇車", bg: SUN, art: A(52) + receipt(78, 70, "$620") + bub(18, 104, "我冇揸車") + B(292) + car(176, 92) + bub(190, 126, "泊車要 $76", "r") },
        { t: "一齊去櫃位換", d: role === "give" ? "張單你自己揸住，交俾職員" : "佢交單俾職員，你報車牌", bg: MINT, art: sign(113, -2, 100, "詢問處") + staff(163, 38) + A(54, [48, 42]) + receipt(100, 50, "$620", 0.66) + desk(118, 102, 90) + B(268) },
        { t: "泊到車，最後先俾錢", d: "換唔到就唔使俾", bg: SUN, art: A(44) + B(282) + car(178, 92) + pay("$18") + sign(168, 34, 92, "免費 2 個鐘", "#14704F") },
      ],
      win: win("收 $18", "慳 $58"),
    };
  if (id === "dining")
    return {
      p: [
        { t: `${gw}唔等，${tw}想食`, d: role === "give" ? "你攞咗飛但唔食喇" : "佢攞咗飛但唔食喇", bg: SUN, art: A(52) + ticket(80, 82, "A38") + bub(18, 92, "唔等喇") + B(282) + bub(188, 126, "我哋想食呀", "r") },
        { t: "餐廳門口見，交飛", d: "對清楚飛號同幾多位", bg: MINT, art: shopFront("#E2573B", "#FFFFFF") + A(44, [34, 42]) + ticket(72, 62, "A38") + arrow(84, 118, 124) + B(168) },
        { t: "張飛用得，最後先俾錢", d: "免費送嘅就唔使俾", bg: SUN, art: A(44) + B(262) + ticket(182, 86, "A38") + tick(244, 86) + pay("$20") },
      ],
      win: win("收 $20", "唔使排"),
    };
  if (id === "offer")
    return {
      p: [
        { t: `${gw}用唔着，${tw}啱用`, d: "今日到期，唔用就嘥咗", bg: SUN, art: A(52) + ticket(80, 82, "$50", "#BFE3D0") + bub(18, 92, "用唔着") + B(282) + bub(194, 120, "我正要買", "r") },
        { t: "舖頭門口見，交券", d: "睇清楚張券未過期", bg: MINT, art: shopFront(G, S) + A(44, [34, 42]) + ticket(72, 62, "$50", "#BFE3D0") + arrow(84, 118, 124) + B(168) },
        { t: "攞到券，最後先俾錢", d: "用 $20 換 $50", bg: SUN, art: A(44) + B(262) + ticket(182, 86, "$50", "#BFE3D0") + tick(244, 86) + pay("$20") },
      ],
      win: win("收 $20", "慳 $30"),
    };
  return {
    p: [
      { t: "一個人唔抵，兩個人就抵", d: "第二件半價，但你只係買一件", bg: SUN, art: A(48) + tee(78, 80, "#FFFFFF", "$200") + bub(14, 110, "我買一件") + B(284) + tee(200, 80, MINT, "$200") + bub(192, 122, "我都買一件", "r") },
      { t: "約好時間，舖頭見面", d: "一齊去收銀處埋單", bg: MINT, art: sign(113, -2, 100, "收銀處") + staff(163, 38) + A(50) + B(280) + desk(110, 102, 106) + `<g transform="translate(116 84) scale(.72)">${tee(0, 0, "#FFFFFF")}</g><g transform="translate(172 84) scale(.72)">${tee(0, 0, "#FFF0C2")}</g>` },
      { t: "錢點分，自己傾", d: "例如兩件 $300，一人一半", bg: SUN, art: A(50) + tee(84, 80, "#FFFFFF") + B(278) + tee(194, 80, MINT) + coin(118, 44, "$150", 27) + coin(212, 44, "$150", 27) },
    ],
    win: ["你慳 $50", "佢慳 $50"],
  };
}

const svgOf = (p: Panel) =>
  `<rect width="326" height="172" fill="${p.bg}"/><rect y="152" width="326" height="20" fill="#00000012"/><g transform="translate(0 14)">${p.art}</g>`;

/** 三格圖；fit = 跟住個位縮（介紹頁一版要睇晒） */
export function HowStory({ id, role, fit = false }: { id: ScenarioId; role: StoryRole; fit?: boolean }) {
  const { p, win } = panels(id, role);
  return (
    <div className={fit ? "flex-1 min-h-0 flex flex-col gap-2" : "space-y-2.5"} data-testid="how-story">
      {p.map((x, i) => (
        <div key={x.t} className={`bg-white rounded-[24px] p-2 ${fit ? "flex-1 min-h-0 flex flex-col [@media(max-height:740px)]:flex-row [@media(max-height:740px)]:items-center [@media(max-height:740px)]:gap-1" : ""}`}>
          <svg
            viewBox="0 0 326 172"
            role="img"
            aria-label={x.t}
            preserveAspectRatio="xMidYMid meet"
            className={`w-full rounded-[18px] ${fit ? "flex-1 min-h-0 [@media(max-height:740px)]:flex-none [@media(max-height:740px)]:!w-[52%] [@media(max-height:740px)]:h-full" : "h-auto"}`}
            style={{ background: x.bg }}
            dangerouslySetInnerHTML={{ __html: svgOf(x) }}
          />
          <div className="flex items-center gap-2.5 px-1.5 pt-1.5 pb-0.5 shrink-0 text-left [@media(max-height:740px)]:shrink [@media(max-height:740px)]:flex-1 [@media(max-height:740px)]:gap-1.5">
            <span className="w-7 h-7 [@media(max-height:740px)]:hidden rounded-full bg-[#094E3C] text-white grid place-items-center text-[16px] font-black shrink-0">
              {i + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-[18px] [@media(max-height:740px)]:text-[16px] font-black leading-tight">{x.t}</span>
              <span className="block text-[14px] text-[#4C6459] leading-snug">{x.d}</span>
            </span>
          </div>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-2 shrink-0 text-[19px] font-black text-center text-[#10352A]">
        <div className="rounded-[18px] py-2.5" style={{ background: role === "give" || id === "groupbuy" ? "#FDB801" : "#BFE3D0" }}>
          {win[0]}
        </div>
        <div className="rounded-[18px] py-2.5" style={{ background: role === "give" || id === "groupbuy" ? "#BFE3D0" : "#FDB801" }}>
          {win[1]}
        </div>
      </div>
    </div>
  );
}

const SEEN = "aah:how2:";
const seen = (id: string) => {
  try {
    return localStorage.getItem(SEEN + id) === "1";
  } catch {
    return true;
  }
};
export function markHowSeen(id: string) {
  try {
    localStorage.setItem(SEEN + id, "1");
  } catch {
    /* 私隱模式：下次再出都冇所謂 */
  }
}

/** 每個功能第一次用先彈，睇過就唔再彈；force = 自己撳「點玩」 */
export function HowFirst({ id, role, force, onClose }: { id: ScenarioId; role: StoryRole; force?: boolean; onClose?: () => void }) {
  const [auto, setAuto] = useState(() => !seen(`${id}:${role}`));
  if (!auto && !force) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="點玩" data-testid="how-first" className="fixed inset-0 z-[1000000000] bg-[#FEE64E] text-[#10352A]">
      <div className="max-w-lg mx-auto h-full flex flex-col gap-3 px-5 pt-[max(calc(env(safe-area-inset-top)+8px),20px)] pb-[max(env(safe-area-inset-bottom),16px)]">
        <h1 className="text-[26px] font-black">點玩？睇圖就明 <span className="text-[16px] font-bold">銀碼係例子</span></h1>
        <HowStory id={id} role={role} fit />
        <button
          type="button"
          onClick={() => {
            markHowSeen(`${id}:${role}`);
            setAuto(false);
            onClose?.();
          }}
          className="h-[58px] rounded-full bg-[#094E3C] text-white text-[20px] font-black shrink-0"
        >
          明喇
        </button>
      </div>
    </div>
  );
}

/** 每張單入面嘅三格細圖：見面 → 換到 → 最後俾 */
export function StepPics({ scenario, price, role, onOpen }: { scenario: ScenarioId; price: number | null; role: StoryRole; onOpen?: () => void }) {
  const gw = role === "give" ? "你" : "佢";
  const tw = role === "give" ? "佢" : "你";
  const two = person(29, 9, Y, "#5B3A1E", gw) + person(82, 9, "#1E7A5E", "#22211F", tw);
  const money = !price
    ? `<circle cx="55" cy="50" r="38" fill="#BFE3D0" stroke="${INK}" stroke-width="2.5"/><text x="55" y="58" text-anchor="middle" font-size="23" fill="${INK}" ${T}>免費</text>`
    : coin(55, 50, `$${price}`, 38, String(price).length > 2 ? 22 : 26);
  const cells: [string, string][] =
    scenario === "groupbuy"
      ? [
          [two, "門口見"],
          [tee(2, 30, "#FFFFFF") + tee(52, 30, MINT), "一齊買"],
          [coin(30, 50, "$", 25, 26) + coin(80, 50, "$", 25, 26), "自己傾"],
        ]
      : [
          [two, scenario === "parking" ? "櫃位見" : "門口見"],
          scenario === "parking"
            ? [receipt(26, 16, "", 1.15) + tick(82, 72), "職員換"]
            : [ticket(12, 32, scenario === "dining" ? "飛" : "券", scenario === "dining" ? S : "#BFE3D0", 86) + tick(92, 72), scenario === "dining" ? "攞飛" : "攞券"],
          [money, price ? (role === "give" ? "最後收" : "最後俾") : "唔使俾"],
        ];
  return (
    <button type="button" onClick={onOpen} aria-label="點玩？睇大圖" data-testid="step-pics" className="w-full grid grid-cols-3 gap-2">
      {cells.map(([art, t]) => (
        <span key={t} className="bg-card rounded-[22px] pt-2.5 pb-3 flex flex-col items-center gap-1 text-[17px] font-black">
          <svg width="92" height="84" viewBox="0 0 110 101" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
          {t}
        </span>
      ))}
    </button>
  );
}

/** 夾單三格進度：搵人 → 約實 → 見面。見到面之後佢哋自己搞掂 */
export function PathBar({ step, dark }: { step: number; dark?: boolean }) {
  return (
    <div className="flex gap-1.5 text-[14px] font-bold" role="img" aria-label={`第 ${Math.min(step + 1, 3)} 步，共 3 步`}>
      {["搵人", "約實", "見面"].map((n, i) => (
        <span key={n} className="flex-1 flex flex-col items-center gap-1">
          <span
            className="w-full h-2 rounded-full"
            style={{ background: i < step ? (dark ? "#FEE64E" : "#094E3C") : i === step ? "#FDB801" : dark ? "#2C6B59" : "#E3C92A" }}
          />
          <span style={{ color: i === step ? (dark ? "#FEE64E" : "#10352A") : dark ? "#CFE3DA" : "#4C4A1E" }}>{n}</span>
        </span>
      ))}
    </div>
  );
}
