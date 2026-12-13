/**
 * 分級處罰（同伺服器 aah__pause_for 一樣）：唔再一次就停用 30 日，改做「暫停配對」逐級加。
 *   冇出現、臨時取消（30 日內各自計）：第 1 次提醒；第 2 次暫停 1 日；第 3 次 7 日；第 4 次起 30 日
 *   遲到（30 日內計）：第 3 次先暫停 1 日；第 4 次 7 日；第 5 次起 30 日
 * 暫停期間照樣睇得、申訴得，只係唔可以出 post 同接 post。
 */
const DAY = 24 * 3600 * 1000;

/** 第 n 次（30 日內）要暫停幾多日；0 = 只係提醒 */
export function pauseDays(count: number): number {
  if (count >= 4) return 30;
  if (count === 3) return 7;
  if (count === 2) return 1;
  return 0;
}

/** 遲到遲一級先罰 */
export function lateArrivalPauseDays(count: number): number {
  return pauseDays(count - 1);
}

export const pauseMs = (days: number) => days * DAY;

/** 第一次見面前／確認見面時講嘅規則（一句講晒） */
export const PENALTY_RULE = "30 日內第 1 次只係提醒（唔扣分）；第 2 次扣分兼暫停配對 1 日；第 3 次 7 日；再有就 30 日。有誤會可以申訴。";
