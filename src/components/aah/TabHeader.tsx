import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { PinArt, shortMall } from "./Tix";
import { MallPicker } from "./MallPicker";
import { RegisterSheet } from "./RegisterSheet";
import { Onboarding, readHowSeen } from "./Onboarding";
import { aah, useAahState } from "@/lib/aah/store";
import { useAahMalls } from "@/lib/aah/malls";
import { browseMall, useCurrentMall, useViewMall } from "@/lib/aah/geo";
import type { Verb } from "@/lib/aah/theme";

/** 搵／放兩個版面共用嘅頭：商場掣、一句大字；未登入就出登入掣；第一次開先出新手教學 */
export function TabHeader({ active, title }: { active: Verb; title: ReactNode }) {
  const { user } = useAahState();
  const { malls } = useAahMalls();
  const current = useCurrentMall(malls);
  const view = useViewMall(malls);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [regOpen, setRegOpen] = useState(false);
  const navigate = useNavigate();
  const replay = useRouterState({
    // TanStack 會將 search 值 JSON 化（how="1" 變 %221%22），用解析咗嘅值先準
    select: (s) => {
      const v = (s.location.search as { how?: unknown }).how;
      return v === "1" || v === 1;
    },
  });
  const [howSeen, setHowSeen] = useState(readHowSeen);
  const showHow = replay || (!howSeen && !user.onboarded);

  const find = active === "find";

  return (
    <header
      className={
        find
          ? "bg-[#094E3C] text-white px-5 pb-5 rounded-b-[30px] pt-[max(1rem,env(safe-area-inset-top))]"
          : "px-5 pb-2 pt-[max(1rem,env(safe-area-inset-top))]"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-label={`轉商場，而家睇緊${view.mall?.name ?? "全港"}`}
          data-testid="mall-chip"
          className={
            view.mall
              ? `h-11 px-4 rounded-full text-[17px] font-bold flex items-center gap-2 min-w-0 ${find ? "bg-[#1C6350]" : "bg-card"}`
              : "h-11 px-4 rounded-full text-[17px] font-black flex items-center gap-2 min-w-0 bg-[#FEE64E] text-[#10352A]"
          }
        >
          <PinArt size={20} />
          <span className="truncate max-w-[12rem]">
            {view.mall ? shortMall(view.mall.name) : "揀商場"}
          </span>
          <ChevronDown className="w-4 h-4 shrink-0" strokeWidth={3} />
        </button>
        {!user.registered && (
          <button
            type="button"
            onClick={() => setRegOpen(true)}
            className={`h-11 px-4 rounded-full text-[16px] font-bold shrink-0 ${find ? "text-white" : "text-[#094E3C]"}`}
          >
            登入
          </button>
        )}
      </div>
      <h1 className="mt-3 text-[28px] font-black leading-tight [&_b]:text-[38px] [&_b]:font-black [&_b]:leading-none [&_b]:text-[#FEE64E]">
        {title}
      </h1>

      <MallPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        malls={malls}
        currentVerified={current.verified}
        onPick={(m) => {
          aah.updateUser({ testMallId: m.id });
          browseMall(m.id);
          setPickerOpen(false);
        }}
        onClear={() => {
          aah.updateUser({ testMallId: null });
          browseMall(null);
          setPickerOpen(false);
        }}
        hasTest={!!user.testMallId || view.mall?.id !== current.mall?.id}
      />
      {showHow && (
        <Onboarding
          onDone={() => {
            setHowSeen(true);
            if (replay) navigate({ to: ".", search: {}, replace: true });
          }}
        />
      )}
      <RegisterSheet
        open={regOpen}
        onClose={() => setRegOpen(false)}
        onDone={() => setRegOpen(false)}
      />
    </header>
  );
}
