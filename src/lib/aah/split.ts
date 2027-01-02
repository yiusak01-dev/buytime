import type { Post } from "./types";

/** 夾單：放單人講好嘅見面時間。錢點分由佢哋見面自己傾，app 唔計 */
export const meetAtOf = (p: Post): number | null => {
  const n = Number(p.fields.meetAt);
  return Number.isFinite(n) && n > 0 ? n : null;
};
