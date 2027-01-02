import { useState } from "react";
import { LOGO_SRC } from "./BrandMark";
import { HowStory, markHowSeen } from "./HowStory";
import type { ScenarioId } from "@/lib/aah/types";
import { aah } from "@/lib/aah/store";
import { geoStore } from "@/lib/aah/geo";

export const HOW_KEY = "aah:howSeen";

export function readHowSeen(): boolean {
  try {
    return localStorage.getItem(HOW_KEY) === "1";
  } catch {
    return false;
  }
}

const KINDS: [ScenarioId, string][] = [
  ["parking", "泊車單"],
  ["dining", "排隊飛"],
  ["offer", "優惠券"],
  ["groupbuy", "夾單"],
];

/** 第一次開 app：一頁三格漫畫，即刻用得；跟住問定位 */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<ScenarioId>("parking");
  const [role, setRole] = useState<"give" | "take">("give");
  function finish(locate = true) {
    markHowSeen(`${kind}:${role}`);
    try {
      localStorage.setItem(HOW_KEY, "1");
    } catch {
      /* 私隱模式：唔記得都冇問題 */
    }
    aah.updateUser({ onboarded: true });
    if (locate) void geoStore.start();
    onDone();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="點樣用啱啱好"
      data-testid="onboarding"
      className="fixed inset-0 z-[90] bg-[#FEE64E] text-[#10352A]"
    >
      <div className="max-w-lg mx-auto h-full flex flex-col gap-2.5 px-5 pt-[max(calc(env(safe-area-inset-top)+12px),28px)] pb-[max(env(safe-area-inset-bottom),20px)]">
        <div className="flex items-center gap-3">
          <img src={LOGO_SRC} alt="啱啱好" className="w-14 shrink-0" />
          <h1 className="text-[24px] font-black leading-[1.15]">唔好嘥，轉俾啱用嘅人</h1>
        </div>
        <div className="grid grid-cols-4 gap-1.5 shrink-0">
          {KINDS.map(([id, n]) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              onClick={() => {
                markHowSeen(`${kind}:${role}`);
                setKind(id);
              }}
              className={`h-11 rounded-full text-[15px] font-black ${kind === id ? "bg-[#094E3C] text-white" : "bg-white"}`}
            >
              {n}
            </button>
          ))}
        </div>
        {kind !== "groupbuy" && (
          <div className="grid grid-cols-2 gap-1.5 shrink-0">
            {(["give", "take"] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={role === r}
                onClick={() => {
                  markHowSeen(`${kind}:${role}`);
                  setRole(r);
                }}
                className={`h-10 rounded-full text-[15px] font-black ${role === r ? "bg-[#FDB801]" : "bg-white/60"}`}
              >
                {r === "give" ? `我有${kind === "parking" ? "單" : kind === "dining" ? "飛" : "券"}想放` : kind === "parking" ? "我揸車，想要單" : `我想要${kind === "dining" ? "飛" : "券"}`}
              </button>
            ))}
          </div>
        )}
        <HowStory id={kind} role={kind === "groupbuy" ? "give" : role} fit />
        <button
          type="button"
          onClick={() => finish()}
          className="h-[60px] rounded-full bg-[#094E3C] text-white text-[20px] font-black active:scale-[0.98] transition-transform shrink-0"
        >
          開始用
        </button>
        <button type="button" onClick={() => finish(false)} className="h-9 text-[15px] font-bold underline underline-offset-4 -mt-1 shrink-0">
          唔開定位，自己揀商場
        </button>
      </div>
    </div>
  );
}
