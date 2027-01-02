import type { Match, Post } from "./types";
import { fmtClock } from "./geo";
import { shortMall } from "@/components/aah/Tix";

/**
 * 一宗配對而家去到邊：首頁、放、我的全部用同一個判斷，唔會一度叫人出發、一度話未約好。
 * go = 約實咗，可以出發。
 */
export type Progress = { line: string; cta: string; go: boolean; act: boolean };

export function progressOf(m: Match, post: Post | undefined, me: string, now: number): Progress {
  const left = m.scenario === "groupbuy" && post?.needCount ? post.needCount + 1 - m.participants.length : 0;
  if (left > 0) return { line: `未齊人，仲欠 ${left} 個`, cta: "傾偈", go: false, act: false };
  const ids = m.participants.map((x) => x.userId);
  const other = m.participants.find((x) => x.userId !== me && !m.confirmedBy.includes(x.userId))?.name ?? "對方";
  if (ids.every((id) => m.arrived[id])) return { line: "大家都到咗", cta: "交收", go: true, act: true };
  if (m.arrived[me]) return { line: `你到咗，等緊 ${m.participants.find((x) => !m.arrived[x.userId])?.name ?? "對方"}`, cta: "睇吓", go: true, act: false };
  if (ids.every((id) => m.confirmedBy.includes(id))) return { line: `${fmtClock(m.meetAt)} 見・${m.meetPlace}`, cta: "去見面", go: true, act: true };
  if (now > m.meetAt) return { line: "未約好，要再揀時間", cta: "揀時間", go: false, act: true };
  if (m.confirmedBy.includes(me)) return { line: `等 ${other} 確認，唔好出發住`, cta: "睇吓", go: false, act: false };
  return { line: `未約好，等你確認 ${fmtClock(m.meetAt)}`, cta: "去確認", go: false, act: true };
}

/** 邊個商場、邊間舖：兩間同名舖都分得清 */
export const whereLine = (mallName: string, shop: string, scenario: string) =>
  scenario === "parking" ? `${shortMall(mallName)}・泊車單` : `${shortMall(mallName)}・${shop}`;
