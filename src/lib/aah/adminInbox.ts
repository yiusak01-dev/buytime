import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAahMode, useAahState } from "./store";

/** 管理員未處理嘅嘢。唔係管理員：伺服器回 null，成個「管理」入口唔會出現 */
export type AdminInbox = {
  reports: number;
  appeals: number;
  feedback: number;
  done_today: number;
  open_posts: number;
  users: number;
};

let inbox: AdminInbox | null = null;
let at = 0;
let forUser = "";
const subs = new Set<() => void>();

export async function refreshAdminInbox(uid: string, force = false) {
  if (!force && forUser === uid && Date.now() - at < 60_000) return;
  if (forUser !== uid) {
    inbox = null;
    subs.forEach((f) => f());
  }
  forUser = uid;
  at = Date.now();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc("aah_admin_inbox");
    if (error || forUser !== uid) return;
    inbox = (data as AdminInbox | null) ?? null;
    subs.forEach((f) => f());
  } catch {
    /* 攞唔到就下次再試 */
  }
}

export function useAdminInbox(): AdminInbox | null {
  const mode = useAahMode();
  const { user } = useAahState();
  const uid = mode === "remote" && user.signedIn ? user.id : "";
  useEffect(() => {
    if (!uid) return;
    void refreshAdminInbox(uid);
    const again = () => void refreshAdminInbox(uid, true);
    window.addEventListener("aah:resume", again);
    return () => window.removeEventListener("aah:resume", again);
  }, [uid]);
  const v = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => inbox,
    () => null,
  );
  return uid && forUser === uid ? v : null;
}

export const inboxTodo = (b: AdminInbox | null) => (b ? b.reports + b.appeals + b.feedback : 0);
