import type { PayMethod, Post } from "./types";

export type QuickKind = "receipt" | "want" | "dining" | "offer" | "offerwant" | "groupbuy";
export type Draft = {
  quick: QuickKind;
  at: number;
  fields: Record<string, string>;
  shop: string;
  price: string;
  free: boolean;
  pay: PayMethod[];
  remark: string;
  leaveMode: number | "custom";
  customTime: string;
  /** 影低嗰張相（淨係部機） */
  pic?: string | null;
};
/** 記住未放出去嗰張，或者「再放一次」要預填嗰張（淨係喺記憶體） */
let draft: Draft | null = null;
export const keepDraft = (d: Draft | null) => void (draft = d);
export function takeDraft(quick: QuickKind): Draft | null {
  const d = draft;
  draft = null;
  return d && d.quick === quick && Date.now() - d.at < 10 * 60000 ? d : null;
}

export const quickOf = (p: Post): QuickKind =>
  p.scenario === "parking" ? (p.direction === "want" ? "want" : "receipt") : p.scenario === "offer" ? (p.direction === "want" ? "offerwant" : "offer") : p.scenario;

/** 「再放一次」：舊嗰張填過嘅嘢照用，唔使由頭打過；時間就要再揀 */
export function reusePost(p: Post): QuickKind {
  const quick = quickOf(p);
  const { remark, meetAt: _m, priceDropAt: _d, ...rest } = p.fields as Record<string, unknown>;
  keepDraft({
    quick,
    at: Date.now(),
    fields: Object.fromEntries(Object.entries(rest).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])),
    shop: p.shop,
    price: p.price ? String(p.price) : "",
    free: p.price === 0,
    pay: p.payMethods,
    remark: remark ? String(remark) : "",
    leaveMode: 30,
    customTime: "",
  });
  return quick;
}
