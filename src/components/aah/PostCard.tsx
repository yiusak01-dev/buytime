import type { AahMall, Post } from "@/lib/aah/types";
import { diningFlag } from "@/lib/aah/scenarios";
import { quoteParkingReceipt } from "@/lib/aah/pricing";

/** 呢個 post 可以慳幾多（顯示得比價錢大，強調係配對唔係買賣） */
export function postSaving(post: Post, mall: AahMall | undefined, now: number): number | null {
  if (post.scenario === "parking" && post.direction === "have" && mall) {
    const q = quoteParkingReceipt(mall, Number(post.fields.receiptAmount ?? 0), now, {
      dining: diningFlag(post.fields),
    });
    if (q.saving == null) return null;
    // 張單寫明換到幾多鐘就跟嗰個數計，同詳情嘅「實慳」一致
    const h = Number(post.fields.hours ?? 0);
    if (h > 0 && q.hours > 0 && h !== q.hours)
      return Math.max(0, Math.round((q.saving / q.hours) * h) - (post.price ?? 0));
    return Math.max(0, q.saving - (post.price ?? 0));
  }
  if (post.scenario === "offer" && post.direction === "have" && post.fields.faceValue) {
    return Math.max(0, Number(post.fields.faceValue) - (post.price ?? 0));
  }
  return null;
}

export function priceLabel(post: Post) {
  if (post.price == null) return post.scenario === "groupbuy" ? "一齊夾" : "";
  if (post.price === 0) return "免費";
  if (post.direction === "want") return `願意俾 $${post.price}`;
  return post.scenario === "dining" ? `多謝金 $${post.price}` : `$${post.price}`;
}
