import { useEffect, useMemo, useState } from "react";
import { aah, useAahState } from "./store";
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
    return Math.max(0, (q.saving ?? 0) - (d.price ?? 0));
  }
  if (d.scenario === "offer") return Math.max(0, Number(d.fields.faceValue ?? 0) - (d.price ?? 0));
  return 0;
}

export type StampCount = { mallId: string; name: string; count: number };

/** 商場印花：每個商場成功交收過幾多次。純粹由真實紀錄計，冇獎、冇排名 */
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
    const by = new Map<string, StampCount>();
    let saved = 0;
    for (const d of rows ?? []) {
      const cur = by.get(d.mallId) ?? { mallId: d.mallId, name: d.mallName, count: 0 };
      cur.count += 1;
      by.set(d.mallId, cur);
      saved += savedOf(
        d,
        malls.find((m) => m.id === d.mallId),
      );
    }
    return {
      ready: rows != null,
      stamps: [...by.values()].sort((a, b) => b.count - a.count),
      saved,
      total: rows?.length ?? 0,
    };
  }, [rows, malls]);
}
