import { buyerParkingSaving } from "./pricing";
import type { AahMall, Post } from "./types";

/** 入場時間：填一次，之後每張泊車單都計返自己實慳幾多（淨係存喺部電話，12 個鐘後唔計） */
const KEY = "aah:entry";
export function saveEntry(ts: number) {
  try {
    localStorage.setItem(KEY, String(ts));
  } catch {
    /* 私隱模式 */
  }
}
export function getEntry(now: number): number | null {
  try {
    const t = Number(localStorage.getItem(KEY));
    return t && t < now && now - t < 12 * 3600_000 ? t : null;
  } catch {
    return null;
  }
}
/** 我揸車，呢張單實際慳幾多（已扣俾對方嗰份，可以係負數） */
export function realSaving(post: Pick<Post, "fields" | "price">, mall: AahMall | undefined, now: number): number | null {
  const t = getEntry(now);
  const h = Number(post.fields.hours ?? 0);
  if (!t || !mall || !h || post.fields.fragment) return null;
  const q = buyerParkingSaving(mall, h, t, now);
  return q ? Math.round(q.saving - (post.price ?? 0)) : null;
}
