import { Link, useRouterState } from "@tanstack/react-router";
import { Search, Plus, UserRound } from "lucide-react";
import { useMemo } from "react";
import { useAahState } from "@/lib/aah/store";
import { inboxTodo, useAdminInbox } from "@/lib/aah/adminInbox";

/** 搵、放、我的三個主畫面共用嘅底部列：每頁位置一樣 */
export function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { matches, user } = useAahState();
  const hasActive = useMemo(
    () =>
      matches.some(
        (m) => m.status === "active" && m.participants.some((p) => p.userId === user.id),
      ),
    [matches, user.id],
  );

  const todo = inboxTodo(useAdminInbox());

  const items = [
    { to: "/" as const, label: "搵", Icon: Search, on: pathname === "/" },
    { to: "/give" as const, label: "放", Icon: Plus, on: pathname === "/give" },
    { to: "/me" as const, label: "我的", Icon: UserRound, on: pathname.startsWith("/me") },
  ];

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 bg-card shadow-[0_-4px_18px_rgba(9,78,60,0.08)]">
      <div className="max-w-lg mx-auto grid grid-cols-3 gap-2 px-4 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
        {items.map(({ to, label, Icon, on }) => (
          <Link
            key={to}
            to={to}
            aria-current={on ? "page" : undefined}
            className="h-[52px] rounded-full flex items-center justify-center gap-2 text-[17px] font-black text-[#10352A] transition-colors"
            style={{ background: on ? "#FEE64E" : "transparent" }}
          >
            <span className="relative">
              <Icon className="w-6 h-6 text-[#094E3C]" strokeWidth={3} />
              {to === "/me" && (hasActive || todo > 0) && (
                <span className="absolute -top-0.5 -right-1 w-3 h-3 rounded-full bg-[#D63A1E] ring-2 ring-card" />
              )}
            </span>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
