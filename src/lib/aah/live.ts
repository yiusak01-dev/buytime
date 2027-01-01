import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAahMode } from "./store";
import type { ScenarioId } from "./types";

/** 公告同緊急暫停：用家一齊睇到。讀唔到就當冇，唔阻住人用。真正擋人嘅係伺服器。 */
export type Notice = { id: string; text: string; mall_id: string | null; mall_name: string | null; until: string };
export type Pause = {
  id: string;
  mall_id: string | null;
  mall_name: string | null;
  scenario: ScenarioId | null;
  until: string | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = () => supabase as any;
const alive = (x: { until: string | null }) => !x.until || Date.parse(x.until) > Date.now();

export async function fetchLive(): Promise<{ notices: Notice[]; pauses: Pause[] }> {
  const [n, p] = await Promise.all([
    sb().from("aah_notices").select("id,text,mall_id,mall_name,until").order("created_at", { ascending: false }).limit(20),
    sb().from("aah_pauses").select("id,mall_id,mall_name,scenario,until").order("created_at", { ascending: false }).limit(20),
  ]);
  return { notices: n.error ? [] : (n.data ?? []), pauses: p.error ? [] : (p.data ?? []) };
}

export function useLive() {
  const mode = useAahMode();
  const [v, setV] = useState<{ notices: Notice[]; pauses: Pause[] }>({ notices: [], pauses: [] });
  useEffect(() => {
    if (mode !== "remote") return;
    let on = true;
    const load = () =>
      void fetchLive().then(
        (x) => on && setV(x),
        () => {},
      );
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    window.addEventListener("aah:resume", load);
    return () => {
      on = false;
      clearInterval(t);
      window.removeEventListener("aah:resume", load);
    };
  }, [mode]);
  return { notices: v.notices.filter(alive), pauses: v.pauses.filter(alive) };
}

/** 呢個商場、呢類嘢而家停緊未 */
export const pauseFor = (ps: Pause[], mallId: string | undefined, sc?: ScenarioId | null) =>
  ps.find((p) => (!p.mall_id || p.mall_id === mallId) && (!p.scenario || p.scenario === sc));
