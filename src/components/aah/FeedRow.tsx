import type { Post } from "@/lib/aah/types";

/** 優惠寫法：「滿額減」寫返銀碼 */
export const dealText = (f: Post["fields"]): string =>
  f.deal === "滿額減" && f.need && f.off ? `滿 $${f.need} 減 $${f.off}` : String(f.deal ?? "");

/** 一行嘅標題：一眼睇到係咩 */
export function rowTitle(p: Post): string {
  const f = p.fields;
  switch (p.scenario) {
    case "parking":
      if (p.direction === "want") return `想要 ${f.hours} 個鐘泊車`;
      if (f.fragment) return `未夠數單 $${f.receiptAmount}（仲差 $${f.shortBy}）`;
      return f.hours ? `可換 ${f.hours} 個鐘泊車` : `單據消費 $${f.receiptAmount}`;
    case "dining":
      return `${p.shop} 飛號 ${f.queueNo}・${f.partySize} 位`;
    case "offer":
      return `${p.shop} ${f.title ?? ""}`.trim();
    case "groupbuy":
      return `${p.shop} ${dealText(f)}`.trim();
  }
}
