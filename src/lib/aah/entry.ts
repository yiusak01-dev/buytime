import { buyerParkingSaving } from "./pricing";
import type { AahMall, Post } from "./types";

/** 入場時間：填一次，之後每張泊車單都計返自己實慳幾多（淨係存喺部電話；換咗商場或者過咗 6 個鐘就當冇填） */
const KEY = "aah:entry";
export function saveEntry(ts: number, mallId: string) {
  try {
    localStorage.setItem(KEY, `${ts}|${mallId}`);
  } catch {
    /* 私隱模式 */
  }
}
export function getEntry(now: number, mallId: string | undefined): number | null {
  try {
    const [a, m] = (localStorage.getItem(KEY) ?? "").split("|");
    const t = Number(a);
    return t && m === mallId && t < now && now - t < 6 * 3600_000 ? t : null;
  } catch {
    return null;
  }
}
/** 我揸車，呢張單實際慳幾多（已扣俾對方嗰份，可以係負數） */
export function realSaving(post: Pick<Post, "fields" | "price">, mall: AahMall | undefined, now: number): number | null {
  const t = getEntry(now, mall?.id);
  const h = Number(post.fields.hours ?? 0);
  if (!t || !mall || !h || post.fields.fragment) return null;
  const q = buyerParkingSaving(mall, h, t, now);
  return q ? Math.round(q.saving - (post.price ?? 0)) : null;
}

/** 完成嗰下計到嘅實慳，記喺部電話，等「我的」同完成頁講同一個數 */
const DONE = "aah:real";
export function realOf(matchId: string): number | null {
  try {
    const v = JSON.parse(localStorage.getItem(DONE) ?? "{}")[matchId];
    return typeof v === "number" ? v : null;
  } catch {
    return null;
  }
}
export function keepReal(matchId: string, n: number) {
  try {
    const o = JSON.parse(localStorage.getItem(DONE) ?? "{}");
    if (o[matchId] === n) return;
    localStorage.setItem(DONE, JSON.stringify(Object.fromEntries([...Object.entries(o), [matchId, n]].slice(-200))));
  } catch {
    /* 私隱模式 */
  }
}
