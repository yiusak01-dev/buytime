import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * 底部固定動作區：實色底 + 頂部分隔線（唔用透明漸變，費事後面啲字透出嚟疊埋）。
 * 自動喺內容尾加一個同高嘅空位，最後一段內容一定碌得出嚟、唔會俾掣遮住。
 */
export function BottomBar({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setH(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <div aria-hidden style={{ height: h + 12 }} />
      <div
        ref={ref}
        className="fixed bottom-0 inset-x-0 z-30 bg-background border-t border-border/70 shadow-[0_-6px_20px_rgba(0,0,0,0.05)]"
      >
        <div
          className={cn(
            "max-w-lg mx-auto px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 space-y-2",
            className,
          )}
        >
          {children}
        </div>
      </div>
    </>
  );
}
