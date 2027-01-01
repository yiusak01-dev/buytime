import type { Post } from "./types";

/**
 * 夾單分錢：淨係計得清楚先寫數字，計唔到就寫分法。
 * 「平分」＝平分慳到嘅錢（唔係平分成張單）。平台唔經手錢，數字係預計，以舖頭為準。
 */
export type Split = {
  /** 我俾、佢俾、每人慳；未知就 null */
  me: number | null;
  them: number | null;
  each: number | null;
  total: number | null;
  /** 滿額減：仲差幾多先夠數 */
  short: number;
  label: string;
  /** 未齊數時：我自己件貨原價（即係最多俾幾多） */
  own: number | null;
};

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** 兩件（或者兩份）一齊買可以慳幾多 */
export function dealSaving(f: Post["fields"], a: number, b: number): number | null {
  switch (f.deal) {
    case "第二件半價":
      return Math.min(a, b) / 2;
    case "買一送一":
      return Math.min(a, b);
    case "滿額減": {
      const need = num(f.need);
      const off = num(f.off);
      return need && off ? (a + b >= need ? off : 0) : null;
    }
    default:
      return null;
  }
}

/** author = 放單人嗰份，joiner = 加入者嗰份；amAuthor 決定邊個係「你」 */
export function splitOf(p: Post, joiner: number | null | undefined, amAuthor: boolean): Split {
  // 三個人：自己睇唔到其他人件貨幾錢，寫「最多」；齊數先計
  const f = p.fields;
  const a = num(f.mine);
  const b = num(joiner);
  const need = num(f.need);
  const short = f.deal === "滿額減" && need ? Math.max(0, need - (a ?? 0) - (b ?? 0)) : 0;
  const talk = f.split === "talk" || !f.split;
  const label = talk ? "到場傾" : (p.needCount ?? 1) > 1 ? "每人減一樣多" : "慳到嘅一人一半";
  const none = { me: null, them: null, each: null, total: null, short, label, own: amAuthor ? a : b };
  if (short > 0 || talk || !a || !b || (p.needCount ?? 1) > 1) return none;
  const save = dealSaving(f, a, b);
  if (!save) return none;
  const each = Math.round((save / 2) * 100) / 100;
  const r = (x: number) => Math.round(x * 100) / 100;
  return { me: r((amAuthor ? a : b) - each), them: r((amAuthor ? b : a) - each), each, total: r(a + b - save), short, label, own: amAuthor ? a : b };
}

export const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** 放單人講好嘅見面時間 */
export const meetAtOf = (p: Post): number | null => num(p.fields.meetAt);

/** 三人「買二送一」：齊晒三個價先計到，最平嗰件平分 */
export function trioPay(p: Post, me: string): { me: number; each: number } | null {
  if (p.fields.deal !== "買二送一" || p.fields.split !== "half") return null;
  const all = new Map<string, number>([[p.authorId, Number(p.fields.mine) || 0]]);
  for (const i of p.interests) if (i.status === "accepted" && i.offer) all.set(i.userId, i.offer);
  const v = [...all.values()];
  if (v.length !== 3 || v.some((x) => !x) || !all.has(me)) return null;
  const each = Math.round((Math.min(...v) / 3) * 100) / 100;
  return { me: Math.round((all.get(me)! - each) * 100) / 100, each };
}
