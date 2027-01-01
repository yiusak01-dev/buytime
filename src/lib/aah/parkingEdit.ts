/** 管理員改換泊車條件：淨係換「$幾多=幾多hr」嘅數字，其他備註（一至四、會員、入車時間…）原封不動。 */
export type EditTier = { amount: number; hours: number; each: boolean; hint?: string };

const TIER = /(每\s*)?\$\s*(\d+(?:\.\d+)?)(\s*[=/]\s*)(\d+(?:\.\d+)?)(\s*hr)/gi;

/** 「@$5/hr」冇鐘數，唔會入嚟；「$1,000」先當「$1000」 */
const plain = (s: string) => s.replace(/(\d),(\d{3})/g, "$1$2");

export function readTiers(cond: string | null | undefined): EditTier[] {
  const text = plain(cond ?? "");
  return [...text.matchAll(TIER)].map((m) => ({
    // 有限制嘅級（「18:00後」「食肆單」）要寫返出嚟，費事改錯第二級
    hint: text.slice(0, m.index).split(/[|｜;；\n（(／、，]/).pop()?.trim() || undefined,
    each: !!m[1],
    amount: Number(m[2]),
    hours: Number(m[4]),
  }));
}

/** 備註入面「$600級只限一至四」指住邊級：改咗金額，備註都要跟住改，唔係條限制會失效 */
export function writeTiers(cond: string, next: EditTier[]): string {
  const old = readTiers(cond);
  let i = 0;
  const out = plain(cond).replace(TIER, (all, each, _a, mid, _h, hr) => {
    const t = next[i++];
    return t ? `${each ?? ""}$${t.amount}${mid}${t.hours}${hr}` : all;
  });
  const amounts = new Map(old.map((t, k) => [t.amount, next[k]?.amount ?? t.amount]));
  const hours = new Map(old.map((t, k) => [t.hours, next[k]?.hours ?? t.hours]));
  return out
    .replace(/\$\s*(\d+)(\s*級)/g, (all, a, tail) => (amounts.has(Number(a)) ? `$${amounts.get(Number(a))}${tail}` : all))
    .replace(/(\d+(?:\.\d+)?)(\s*hr\s*級)/gi, (all, h, tail) => (hours.has(Number(h)) ? `${hours.get(Number(h))}${tail}` : all));
}
