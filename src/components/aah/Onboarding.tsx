import { LOGO_SRC } from "./BrandMark";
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

const STEPS = [
  {
    label: "搵到",
    art: (
      <svg viewBox="0 0 116 112" className="h-full max-h-[132px] w-auto" aria-hidden="true">
        <path d="M22 8h72v88l-9-7-9 7-9-7-9 7-9-7-9 7-9-7-9 7z" fill="#094E3C" />
        <path d="M36 26h44M36 38h28" stroke="#FEE64E" strokeWidth="6" strokeLinecap="round" />
        <circle cx="80" cy="70" r="21" fill="#FFFFFF" stroke="#FDB801" strokeWidth="8" />
        <path d="M95 86l13 14" stroke="#FDB801" strokeWidth="10" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    label: "見面",
    art: (
      <svg viewBox="0 0 116 112" className="h-full max-h-[132px] w-auto" aria-hidden="true">
        <path d="M8 92h100" stroke="#DDE9E2" strokeWidth="10" strokeLinecap="round" />
        <circle cx="24" cy="48" r="13" fill="#FDB801" />
        <path d="M8 90c0-32 32-32 32 0z" fill="#FDB801" />
        <circle cx="92" cy="48" r="13" fill="#094E3C" />
        <path d="M76 90c0-32 32-32 32 0z" fill="#094E3C" />
        <path d="M58 62c-12-15-17-22-17-31a17 17 0 0 1 34 0c0 9-5 16-17 31z" fill="#E2573B" />
        <circle cx="58" cy="31" r="7" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    label: "換到\n先俾錢",
    art: (
      <svg viewBox="0 0 116 112" className="h-full max-h-[132px] w-auto" aria-hidden="true">
        <circle cx="38" cy="46" r="28" fill="#094E3C" />
        <path
          d="M25 47l10 10 17-20"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="82" cy="74" r="27" fill="#FDB801" />
        <text x="82" y="85" textAnchor="middle" fontSize="32" fontWeight="800" fill="#094E3C">
          $
        </text>
      </svg>
    ),
  },
];

/** 第一次開 app：一頁三幅圖，即刻用得；跟住問定位 */
export function Onboarding({ onDone }: { onDone: () => void }) {
  function finish() {
    try {
      localStorage.setItem(HOW_KEY, "1");
    } catch {
      /* 私隱模式：唔記得都冇問題 */
    }
    aah.updateUser({ onboarded: true });
    void geoStore.start();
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
      <div className="max-w-lg mx-auto h-full flex flex-col gap-4 px-6 pt-[max(calc(env(safe-area-inset-top)+12px),28px)] pb-[max(env(safe-area-inset-bottom),20px)]">
        <div className="flex items-center gap-4">
          <img src={LOGO_SRC} alt="啱啱好" className="w-20 shrink-0" />
          <h1 className="text-[30px] font-black leading-[1.15]">
            唔好嘥，
            <br />
            轉俾啱用嘅人
          </h1>
        </div>
        <div className="flex-1 min-h-0 flex flex-col gap-3">
          {STEPS.map((s) => (
            <div
              key={s.label}
              className="flex-1 min-h-0 bg-white rounded-[26px] flex items-center gap-4 px-5 py-3"
            >
              <span className="w-[150px] h-full grid place-items-center shrink-0">{s.art}</span>
              <span className="text-[28px] font-black leading-tight whitespace-pre-line">{s.label}</span>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={finish}
          className="h-[60px] rounded-full bg-[#094E3C] text-white text-[20px] font-black active:scale-[0.98] transition-transform shrink-0"
        >
          開始用
        </button>
        <div className="text-center text-[14px] -mt-1">會用定位，搵你喺邊個商場</div>
      </div>
    </div>
  );
}
