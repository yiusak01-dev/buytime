/* ================= 舖頭 ================= */

export type MallShop = { name: string; nameEn?: string | null; category?: string | null };

/** 舖名比較：唔理大細楷、全形半形、空格同標點；拎走括號入面嘅分店名 */
export function normShop(s: string | null | undefined): string {
  return String(s ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[(（[【].*?[)）\]】]/g, "")
    .replace(/[\s\u3000'’`.,，。·・&＆\-_/|:：!！]+/g, "");
}

/** 打嘅舖名喺唔喺商場名單（兩邊互相包含都當係）；太短嘅唔判斷 */
export function shopInList(name: string, shops: MallShop[]): boolean {
  const n = normShop(name);
  if (n.length < 2 || !shops.length) return true;
  return shops.some((s) =>
    [s.name, s.nameEn].some((x) => {
      const k = normShop(x);
      return k.length >= 2 && (k.includes(n) || n.includes(k));
    }),
  );
}

/** 打緊字時俾幾個名單入面嘅名揀 */
export function shopMatches(input: string, shops: MallShop[], limit = 4): MallShop[] {
  const n = normShop(input);
  if (!n) return [];
  return shops.filter((s) => normShop(s.name).includes(n) || normShop(s.nameEn).includes(n)).slice(0, limit);
}
