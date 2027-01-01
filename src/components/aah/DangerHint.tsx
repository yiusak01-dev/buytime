import { ShieldAlert } from "lucide-react";
import { dangerHint } from "@/lib/aah/rules";

export function DangerHint({ text, scenario, onReport }: { text: string; scenario?: string; onReport?: () => void }) {
  const h = dangerHint(text, scenario);
  if (!h) return null;
  return (
    <div data-testid="danger-hint" className="mt-1.5 flex items-center gap-2 rounded-[16px] bg-[#FFE2D6] text-[#8A2E12] px-3.5 py-2.5 text-[15px] font-bold text-left">
      <ShieldAlert className="w-5 h-5 shrink-0" />
      <span className="flex-1">{h}</span>
      {onReport && (
        <button type="button" onClick={onReport} className="shrink-0 h-9 px-3 rounded-full bg-white text-[15px]">
          舉報
        </button>
      )}
    </div>
  );
}
