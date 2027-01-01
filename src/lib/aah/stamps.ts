import { useEffect, useMemo, useState } from "react";
import { aah, useAahState } from "./store";
import { realOf } from "./entry";
import { quoteParkingReceipt } from "./pricing";
import { diningFlag } from "./scenarios";
import type { AahMall, DoneRow } from "./types";

/** 呢次我大約慳咗幾多（淨係計我係攞嘢嗰個；計唔到就 0） */
export function savedOf(
  d: Pick<DoneRow, "scenario" | "mine" | "direction" | "fields" | "price" | "at">,
  mall: AahMall | undefined,
): number {
  const iTake = d.direction === "want" ? d.mine : !d.mine;
  if (!iTake) return 0;
  if (d.scenario === "parking" && mall) {
    const q = quoteParkingReceipt(mall, Number(d.fields.receiptAmount ?? 0), d.at, {
      dining: diningFlag(d.fields),
    });
    // 張單寫明換幾多個鐘就跟嗰個計（同列表、詳情一致）
    const h = Number(d.fields.hours ?? 0);
    const gross = h > 0 && q.hours > 0 && h !== q.hours ? Math.round(((q.saving ?? 0) / q.hours) * h) : (q.saving ?? 0);
    return Math.max(0, gross - (d.price ?? 0));
  }
  if (d.scenario === "offer") return Math.max(0, Number(d.fields.faceValue ?? 0) - (d.price ?? 0));
  return 0;
}

export type StampCount = { key: string; name: string; count: number; last: number };

/**
 * 印花用嘅商場名：同一個商場分幾個停車場／幾期，合埋做一個印花。
 * 「東薈城 南面P2 (Citygate South P2)」→「東薈城」；「屯門市廣場 2期 (…)」→「屯門市廣場」
 */
export function stampName(name: string | null | undefined): string {
  const s = (name ?? "")
    .replace(/\s*[（(].*$/, "")
    .replace(/\s*(?:南面|北面)?\s*P\d$/, "")
    .replace(/\s*\d\s*期$/, "")
    .trim();
  return s === "apm" ? "APM" : s;
}

const DAY = 86400_000;
const hkDay = (at: number) => Math.floor((at + 8 * 3600_000) / DAY);

/**
 * 邊啲交收計印花（防止兩個人對住撳嚟儲）：
 * 同一個商場一日最多一次；同一班人一星期只計一次。唔影響「成功交收」次數。
 */
export function countedIds(rows: DoneRow[]): Set<string> {
  const ok = new Set<string>();
  const dayMall = new Set<string>();
  const metAt = new Map<string, number>();
  for (const d of [...rows].sort((a, b) => a.at - b.at)) {
    const k = `${hkDay(d.at)}|${stampName(d.mallName)}`;
    if (dayMall.has(k)) continue;
    const allMet =
      d.partners.length > 0 &&
      d.partners.every((p) => d.at - (metAt.get(p) ?? -Infinity) < 7 * DAY);
    if (allMet) continue;
    ok.add(d.id);
    dayMall.add(k);
    for (const p of d.partners) metAt.set(p, d.at);
  }
  return ok;
}

export type District = {
  name: string;
  /** 呢區所有商場（已合併） */
  malls: { key: string; name: string; count: number; last: number }[];
  got: number;
  /** 3 個商場或以上先有隱藏地區印 */
  seal: boolean;
  full: boolean;
};

/** 3 個商場或以上嘅區先有地區印；得一兩個就太易，冇意思 */
export const SEAL_MIN = 3;

export function districtsOf(malls: AahMall[], stamps: StampCount[]): District[] {
  const by = new Map(stamps.map((s) => [s.key, s]));
  const groups = new Map<string, Map<string, District["malls"][number]>>();
  const placed = new Set<string>();
  for (const m of malls) {
    const key = stampName(m.name);
    if (placed.has(key)) continue;
    placed.add(key);
    const s = by.get(key);
    const d = m.district || "其他";
    if (!groups.has(d)) groups.set(d, new Map());
    groups.get(d)!.set(key, { key, name: key, count: s?.count ?? 0, last: s?.last ?? 0 });
  }
  // 商場之後落咗架：儲過嘅印花都唔會唔見
  for (const s of stamps)
    if (!placed.has(s.key)) {
      if (!groups.has("其他")) groups.set("其他", new Map());
      groups.get("其他")!.set(s.key, { ...s });
    }
  return [...groups].map(([name, g]) => {
    const list = [...g.values()].sort((a, b) => b.count - a.count);
    const got = list.filter((x) => x.count > 0).length;
    const seal = name !== "其他" && list.length >= SEAL_MIN;
    return { name, malls: list, got, seal, full: got === list.length };
  });
}

/** 商場印花：純粹由真實成功交收計，泊車單、排隊飛、優惠券、夾單都計。冇獎、冇排名 */
export function useStamps(malls: AahMall[]) {
  const { user, matches } = useAahState();
  const [rows, setRows] = useState<DoneRow[] | null>(null);
  const doneKey = matches.filter((m) => m.status === "completed").length;
  useEffect(() => {
    if (!user.registered) {
      setRows([]);
      return;
    }
    let alive = true;
    aah.myDone().then(
      (r) => alive && setRows(r),
      () => alive && setRows((x) => x ?? []),
    );
    return () => {
      alive = false;
    };
  }, [user.id, user.registered, doneKey]);

  return useMemo(() => {
    const all = rows ?? [];
    const counted = countedIds(all);
    const by = new Map<string, StampCount>();
    let saved = 0;
    for (const d of all) {
      saved +=
        realOf(d.id) ??
        savedOf(
          d,
          malls.find((m) => m.id === d.mallId),
        );
      if (!counted.has(d.id)) continue;
      const key = stampName(d.mallName);
      const cur = by.get(key) ?? { key, name: key, count: 0, last: 0 };
      cur.count += 1;
      cur.last = Math.max(cur.last, d.at);
      by.set(key, cur);
    }
    const stamps = [...by.values()].sort((a, b) => b.last - a.last);
    const districts = districtsOf(malls, stamps);
    return {
      ready: rows != null,
      /** 最近儲到嘅排頭 */
      stamps,
      counted,
      districts,
      totalMalls: districts.reduce((a, d) => a + d.malls.length, 0),
      saved,
      total: all.length,
    };
  }, [rows, malls]);
}
