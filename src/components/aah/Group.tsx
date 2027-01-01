import { Lock } from "lucide-react";

/** 未註冊：每類頭幾個以外鎖住 */
export function LockRow({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full h-16 rounded-[22px] bg-[#094E3C] text-white flex items-center justify-center gap-2 text-[17px] font-black"
      data-testid="lock-card"
    >
      <Lock className="w-5 h-5 text-[#FEE64E]" />
      仲有 {count} 個，免費登記就睇晒
    </button>
  );
}
