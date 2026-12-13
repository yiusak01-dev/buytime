import { POINTS } from "@/lib/aah/points";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Ban,
  ChevronRight,
  KeyRound,
  Loader2,
  LogOut,
  MessageSquareText,
  Pencil,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { Match } from "@/lib/aah/types";
import { Switch } from "@/components/ui/switch";
import { rowTitle } from "@/components/aah/FeedRow";
import { AppLayout } from "@/components/AppLayout";
import { BottomSheet, Chip, DemoBadge, ScenarioTag } from "@/components/aah/ui";
import { RegisterSheet } from "@/components/aah/RegisterSheet";
import { MallPicker } from "@/components/aah/MallPicker";
import { PushSettingRow } from "@/components/aah/PushPrompt";
import { BlockListSheet } from "@/components/aah/ReportBlockSheet";
import {
  aah,
  aahErrorText,
  getSettings,
  testLocationAllowed,
  useAahMode,
  useAahState,
  isBanned,
  DAY,
} from "@/lib/aah/store";
import { useAahMalls } from "@/lib/aah/malls";
import { useCurrentMall, useNow, fmtClock, fmtAgo } from "@/lib/aah/geo";
import { SCENARIOS, SCENARIO_LIST } from "@/lib/aah/scenarios";
import { nicknameProblem, nextNicknameChangeAt } from "@/lib/aah/nickname";

export const Route = createFileRoute("/me")({
  head: () => ({ meta: [{ title: "我的配對 · 啱啱好" }] }),
  component: MePage,
});

const STATUS_LABEL = {
  active: "交收中",
  completed: "已完成",
  cancelled: "已取消",
  noshow: "有人冇出現",
} as const;

function MePage() {
  const { user, posts, matches } = useAahState();
  const { malls } = useAahMalls();
  const current = useCurrentMall(malls);
  const now = useNow(30000);
  const [regOpen, setRegOpen] = useState(false);
  const [blocksOpen, setBlocksOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [appealText, setAppealText] = useState("");
  const [nickOpen, setNickOpen] = useState(false);
  const [nickDraft, setNickDraft] = useState("");
  const [nickBusy, setNickBusy] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState("");
  const [delBusy, setDelBusy] = useState(false);
  const navigate = useNavigate();

  const myMatches = useMemo(
    () => matches.filter((m) => m.participants.some((p) => p.userId === user.id)),
    [matches, user.id],
  );
  const activeMatches = myMatches.filter((m) => m.status === "active");

  // 改暱稱：配對緊、有 post 開緊、30 日內改過就唔改得
  const nextNickAt = nextNicknameChangeAt(user.nicknameChangedAt, now);
  const myOpenPosts = posts.filter(
    (p) => p.authorId === user.id && p.status === "open" && p.leaveAt > now,
  );
  const pastMatches = myMatches.filter((m) => m.status !== "active");
  const nickBlock = nextNickAt
    ? `暱稱 30 日只可以改一次，${new Date(nextNickAt).toLocaleDateString("zh-HK")} 之後先改得。`
    : activeMatches.length > 0 || myOpenPosts.length > 0
      ? "你有 post 開緊或者配對緊，完成或者取消之後先改得暱稱。"
      : null;
  const myOldPosts = posts
    .filter((p) => p.authorId === user.id && (p.status === "expired" || p.status === "cancelled"))
    .slice(0, 10);

  // 配對同過期／取消咗嘅 post 合埋一條，最新排頭
  const [showAllHistory, setShowAllHistory] = useState(false);
  const history = [
    ...pastMatches.map((m) => {
      const mp = posts.find((p) => p.id === m.postId);
      return {
        key: `m-${m.id}`,
        to: "/match/$matchId" as const,
        params: { matchId: m.id },
        at: m.endedAt ?? m.createdAt,
        emoji: SCENARIOS[m.scenario].emoji,
        title: mp ? rowTitle(mp) : m.scenario === "parking" ? "泊車單" : m.shop,
        mall: m.mallName,
        status: m.status as string,
        label: STATUS_LABEL[m.status],
        rated: m.rated,
      };
    }),
    ...myOldPosts.map((p) => ({
      key: `p-${p.id}`,
      to: "/post/$postId" as const,
      params: { postId: p.id },
      at: p.createdAt,
      emoji: SCENARIOS[p.scenario].emoji,
      title: p.scenario === "parking" ? rowTitle(p) : p.shop,
      mall: p.mallName,
      status: p.status as string,
      label: p.status === "expired" ? "已過期" : "已取消",
      rated: undefined as Match["rated"] | undefined,
    })),
  ].sort((x, y) => y.at - x.at);

  const banned = isBanned(user, now);
  // 最近一次紀錄（對方報冇出現／系統暫停）：48 小時內可以申訴
  const penaltyAt = user.penaltyAt ?? 0;
  // 只計今次紀錄之後提交嘅申訴（舊嘅申訴唔應該擋住今次）
  const appeal = user.appeal && penaltyAt && user.appeal.at >= penaltyAt - 60000 ? user.appeal : undefined;
  const recentRecord = !!penaltyAt && now - penaltyAt < 2 * DAY;
  const canAppeal = recentRecord && !appeal;
  const showPenalty = banned || recentRecord || (!!appeal && appeal.status === "pending");
  const mode = useAahMode();

  return (
    <AppLayout>
      {/* 同「搵」「放」一樣嘅頭：左邊個名，下面一張卡 */}
      <header className="px-4 pt-4 pb-2 space-y-3">
        <div className="flex items-center justify-between gap-2 h-9">
          <span className="text-[22px] font-black tracking-tight">啱啱好</span>
          <span className="text-[13px] font-bold text-muted-foreground">我的</span>
        </div>
        {user.registered ? (
          <div className="flex items-center justify-between bg-card shadow-[var(--shadow-card)] rounded-2xl px-4 py-3">
            <div>
              <div className="font-black text-lg">{user.nickname}</div>
              <div className="text-xs opacity-70">
                {user.email ?? user.phone?.replace(/(\+852)(\d{4})(\d{4})/, "$1 $2 ••••")}
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-bold">成功交收 {user.completed} 次</div>
              <div className="text-xs opacity-70" data-testid="points">
                積分 {user.points}（{POINTS.pinCost} 分換一次置頂）
              </div>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setRegOpen(true)}
            className="w-full flex items-center justify-between bg-card shadow-[var(--shadow-card)] rounded-2xl px-4 py-3 text-left"
          >
            <div>
              <div className="font-black">{user.signedIn ? "未完成註冊" : "未註冊"}</div>
              <div className="text-xs opacity-70">
                {user.signedIn ? "改個暱稱就可以開始用" : "用 email 註冊或者登入"}
              </div>
            </div>
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </header>

      <div className="px-4 pt-2 pb-10 space-y-5">
        {/* 暫停配對／冇出現紀錄 + 申訴 */}
        {showPenalty && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-3">
            <div className="font-black text-red-900 flex items-center gap-1.5">
              <ShieldAlert className="w-5 h-5" />
              {banned ? "暫停配對中" : "有一次冇出現紀錄"}
            </div>
            <div className="text-sm text-red-900">
              {banned
                ? `${user.penaltyNote ? user.penaltyNote.replace(/（.*）$/, "") : "對方報告你冇出現"}，暫停配對到 ${new Date(user.bannedUntil!).toLocaleString("zh-HK", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}。期間照樣睇得、進行中嘅對話照樣傾得，只係唔可以放嘢同撳有興趣。`
                : "對方報告你冇出現。第一次只係提醒，唔會暫停；30 日內再有就會暫停配對。"}
            </div>
            {appeal ? (
              <div className="text-sm bg-white rounded-xl p-3">
                {appeal.status === "rejected"
                  ? "申訴審核咗，維持紀錄。"
                  : `申訴已提交（${fmtAgo(appeal.at, now)}），人手審核緊。`}
              </div>
            ) : canAppeal ? (
              <div className="space-y-2">
                <div className="text-sm font-semibold">覺得被誤會？48 小時內可以申訴：</div>
                <textarea
                  value={appealText}
                  onChange={(e) => setAppealText(e.target.value.slice(0, 300))}
                  placeholder="例如：電話冇電／停車場收唔到 GPS／對方冇去"
                  className="w-full min-h-24 rounded-xl border border-red-200 bg-white p-3 text-sm outline-none"
                />
                <button
                  disabled={appealText.trim().length < 5}
                  onClick={() =>
                    aah.submitAppeal(appealText.trim()).then(
                      () => toast.success("已提交申訴"),
                      (e) => toast.error(aahErrorText(e)),
                    )
                  }
                  className="w-full h-11 rounded-2xl bg-red-700 text-white font-bold disabled:opacity-40"
                >
                  提交申訴
                </button>
              </div>
            ) : (
              <div className="text-xs text-red-800">申訴期（48 小時）已經過咗。</div>
            )}
          </div>
        )}

        {/* 進行中 */}
        <section className="space-y-2">
          <div className="font-bold">進行中</div>
          {activeMatches.length === 0 && myOpenPosts.length === 0 ? (
            <div className="bg-card rounded-2xl p-5 text-sm text-muted-foreground text-center">
              暫時冇。
              <Link to="/" className="underline font-semibold">
                去睇吓附近有咩
              </Link>
            </div>
          ) : (
            <>
              {activeMatches.map((m) => (
                <Link
                  key={m.id}
                  to="/match/$matchId"
                  params={{ matchId: m.id }}
                  className="flex items-center gap-3 bg-card rounded-2xl p-4 shadow-[var(--shadow-card)] border-l-[6px]"
                  style={{ borderLeftColor: SCENARIOS[m.scenario].color }}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <ScenarioTag scenario={m.scenario} />
                      <span className="text-xs font-bold text-[#E8642A]">
                        {(() => {
                          const gp = m.scenario === "groupbuy" ? posts.find((x) => x.id === m.postId) : undefined;
                          if (gp?.needCount && m.participants.length < gp.needCount + 1)
                            return `未齊人・仲欠 ${gp.needCount + 1 - m.participants.length} 人`;
                          const ids = m.participants.map((x) => x.userId);
                          const allArrived = ids.every((id) => m.arrived[id]);
                          const allConfirmed = ids.every((id) => m.confirmedBy.includes(id));
                          if (allArrived) return "雙方已到";
                          if (allConfirmed) return "約好見面";
                          if (m.confirmedBy.includes(user.id)) return "等對方確認";
                          return "已配對・未約好";
                        })()}
                      </span>
                    </div>
                    <div className="font-bold mt-1 truncate">
                      {m.scenario === "parking" ? "泊車單" : m.shop}
                      {/* 夾單未齊人仲未約見面，唔好顯示預設地點時間 */}
                      {(() => {
                        const gp = m.scenario === "groupbuy" ? posts.find((x) => x.id === m.postId) : undefined;
                        return gp?.needCount && m.participants.length < gp.needCount + 1
                          ? ""
                          : `・${m.meetPlace} ${fmtClock(m.meetAt)}`;
                      })()}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      同{" "}
                      {m.participants
                        .filter((p) => p.userId !== user.id)
                        .map((p) => p.name)
                        .join("、")}
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                </Link>
              ))}
              {myOpenPosts.map((p) => (
                <Link
                  key={p.id}
                  to="/post/$postId"
                  params={{ postId: p.id }}
                  className="flex items-center gap-3 bg-card rounded-2xl p-4 shadow-[var(--shadow-card)] border-l-[6px]"
                  style={{ borderLeftColor: SCENARIOS[p.scenario].color }}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <ScenarioTag scenario={p.scenario} direction={p.direction} />
                      <span className="text-xs text-muted-foreground">等緊有人接</span>
                    </div>
                    <div className="font-bold mt-1 truncate">
                      {p.scenario === "parking" ? rowTitle(p) : p.shop}・{p.mallName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {p.interests.filter((i) => i.status === "pending").length} 人有興趣・
                      {fmtClock(p.leaveAt)} 過期
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                </Link>
              ))}
            </>
          )}
        </section>

        {/* 紀錄：一張卡、按日分組、預設淨係睇最近 5 個（好多就撳「睇晒」） */}
        {history.length > 0 && (
          <section className="space-y-2" data-testid="history">
            <div className="flex items-baseline justify-between">
              <div className="font-bold">紀錄</div>
              <div className="text-xs text-muted-foreground">
                完成 {history.filter((h) => h.status === "completed").length} 次・共 {history.length} 個
              </div>
            </div>
            <div className="bg-card rounded-2xl divide-y divide-border overflow-hidden">
              {(showAllHistory ? history : history.slice(0, HISTORY_PREVIEW)).map((h, i, arr) => {
                const day = dayLabel(h.at, now);
                const newDay = i === 0 || dayLabel(arr[i - 1].at, now) !== day;
                return (
                  <div key={h.key}>
                    {newDay && (
                      <div className="px-4 pt-2.5 pb-1 text-xs font-bold text-muted-foreground bg-background/60">
                        {day}
                      </div>
                    )}
                    <Link
                      to={h.to}
                      params={h.params}
                      className="flex items-center gap-3 px-4 py-2.5"
                    >
                      <span className="text-base shrink-0">{h.emoji}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{h.title}</div>
                        <div className="text-xs text-muted-foreground truncate">
                          {fmtClock(h.at)}・{h.mall}
                          {h.rated ? (h.rated === "up" ? "・👍" : "・👎") : ""}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "text-xs shrink-0 px-2 py-0.5 rounded-full",
                          h.status === "completed"
                            ? "bg-[#E3F5EC] text-[#1d6b47]"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {h.label}
                      </span>
                    </Link>
                  </div>
                );
              })}
            </div>
            {history.length > HISTORY_PREVIEW && (
              <button
                onClick={() => setShowAllHistory((v) => !v)}
                className="w-full h-10 rounded-2xl bg-card text-sm font-semibold text-muted-foreground"
              >
                {showAllHistory ? "收埋" : `睇晒全部（${history.length}）`}
              </button>
            )}
          </section>
        )}

        {/* 設定 */}
        <section className="bg-card rounded-2xl p-4 space-y-4">
          <div className="font-bold">通知設定</div>
          <PushSettingRow />
          <div className="flex flex-wrap gap-2">
            {SCENARIO_LIST.map((id) => {
              const on = user.notifyCats.includes(id);
              return (
                <Chip
                  key={id}
                  active={on}
                  onClick={() =>
                    aah.updateUser({
                      notifyCats: on
                        ? user.notifyCats.filter((c) => c !== id)
                        : [...user.notifyCats, id],
                    })
                  }
                >
                  {SCENARIOS[id].emoji} {SCENARIOS[id].label}
                </Chip>
              );
            })}
          </div>
          <label className="flex items-center justify-between">
            <span className="text-sm">到商場時通知我附近有咩着數</span>
            <Switch
              checked={user.notifyOpportunities}
              onCheckedChange={(v) => aah.updateUser({ notifyOpportunities: v })}
            />
          </label>
          <label className="flex items-center justify-between">
            <span className="text-sm">
              推廣通知（商戶消息、廣告）
              <span className="block text-xs text-muted-foreground">
                預設唔開；開咗先會收，隨時可以熄
              </span>
            </span>
            <Switch
              checked={user.notifyPromotions}
              onCheckedChange={(v) => aah.updateUser({ notifyPromotions: v })}
            />
          </label>
        </section>

        {/* 安全：封鎖名單（舉報／封鎖喺 post 同配對畫面右上角） */}
        {user.registered && (
          <section className="bg-card rounded-2xl px-4 py-1">
            <button
              onClick={() => setBlocksOpen(true)}
              className="w-full flex items-center gap-3 py-3 text-left"
            >
              <Ban className="w-4 h-4 text-muted-foreground" />
              <span className="flex-1">
                <span className="text-sm block">封鎖名單</span>
                <span className="text-xs text-muted-foreground block">
                  喺 post 或者配對畫面撳旗仔，可以舉報或者封鎖用戶
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            </button>
          </section>
        )}

        {testLocationAllowed(mode) && (
          <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3 text-sm">
            <div className="font-bold text-amber-900 flex items-center gap-1.5">
              <DemoBadge />
              {mode === "local" ? "示範設定" : "試用設定"}
            </div>
            <button
              onClick={() => setPickerOpen(true)}
              className="w-full h-11 rounded-xl bg-white border border-amber-300 font-semibold"
            >
              測試位置：
              {current.test
                ? current.mall?.name
                : current.verified
                  ? `GPS（${current.mall?.name}）`
                  : "未揀"}
            </button>
            {mode === "local" && (
              <button
                onClick={() => {
                  aah.resetDemo();
                  toast("已重設示範資料");
                }}
                className="w-full h-11 rounded-xl bg-white border border-amber-300 font-semibold"
              >
                重設示範資料
              </button>
            )}
          </section>
        )}

        {mode === "remote" && user.signedIn && (
          <section className="bg-card rounded-2xl p-4 space-y-1">
            <div className="font-bold pb-1">帳戶</div>
            {user.registered && (
              <button
                onClick={() => {
                  setNickDraft(user.nickname ?? "");
                  setNickOpen(true);
                }}
                className="w-full flex items-center gap-3 py-2.5 text-left"
              >
                <Pencil className="w-4 h-4 text-muted-foreground" />
                <span className="flex-1 text-sm">暱稱</span>
                <span className="text-sm text-muted-foreground">{user.nickname}</span>
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              </button>
            )}
            {user.email && (
              <button
                onClick={() =>
                  aah.resetPassword(user.email!).then(
                    () =>
                      toast.success("已寄出重設密碼 email", {
                        description: `去 ${user.email} 撳「重設密碼」就可以改`,
                      }),
                    (e) => toast.error(aahErrorText(e)),
                  )
                }
                className="w-full flex items-center gap-3 py-2.5 text-left"
              >
                <KeyRound className="w-4 h-4 text-muted-foreground" />
                <span className="flex-1 text-sm">改密碼</span>
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              </button>
            )}
            <button
              onClick={() =>
                aah.signOut().then(
                  () => toast("已登出"),
                  (e) => toast.error(aahErrorText(e)),
                )
              }
              className="w-full flex items-center gap-3 py-2.5 text-left"
            >
              <LogOut className="w-4 h-4 text-muted-foreground" />
              <span className="flex-1 text-sm">登出</span>
            </button>
            <button
              onClick={() => {
                setDelText("");
                setDelOpen(true);
              }}
              className="w-full flex items-center gap-3 py-2.5 text-left text-destructive"
            >
              <Trash2 className="w-4 h-4" />
              <span className="flex-1 text-sm">刪除帳戶</span>
            </button>
          </section>
        )}

        <FeedbackCard registered={user.registered} onRegister={() => setRegOpen(true)} />

        <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          <Link to="/" search={{ how: "1" }} className="underline">
            點樣用
          </Link>
          <Link to="/help" className="underline">
            常見問題
          </Link>
          <Link to="/terms" className="underline">
            服務條款
          </Link>
          <Link to="/privacy" className="underline">
            私隱政策
          </Link>
          <a href="mailto:support@buytime.hk" className="underline">
            聯絡我們
          </a>
        </div>
      </div>

      <RegisterSheet
        open={regOpen}
        onClose={() => setRegOpen(false)}
        onDone={() => setRegOpen(false)}
      />
      <BlockListSheet open={blocksOpen} onClose={() => setBlocksOpen(false)} />
      <BottomSheet open={delOpen} onClose={() => !delBusy && setDelOpen(false)} title="刪除帳戶">
        <div className="space-y-3 pb-2">
          <div className="bg-red-50 text-red-900 rounded-2xl p-4 text-sm space-y-1.5">
            <div className="font-bold">刪除之後冇得還原：</div>
            <div>・你嘅 email、暱稱、推送裝置同位置紀錄會被清走</div>
            <div>・仲開緊嘅 post 會收埋</div>
            <div>・對方嘅配對紀錄會保留，但你個名同訊息會變做「已刪除」</div>
            <div>・之後可以用同一個 email 重新註冊，但會係一個新帳戶</div>
          </div>
          {activeMatches.length > 0 && (
            <div className="text-sm bg-amber-50 text-amber-900 rounded-xl px-3 py-2">
              你有進行中嘅配對，完成或者取消咗先可以刪除。
            </div>
          )}
          <input
            value={delText}
            onChange={(e) => setDelText(e.target.value)}
            placeholder="輸入「刪除」確認"
            className="w-full h-12 px-4 rounded-2xl border border-border bg-background outline-none text-base"
          />
          <button
            disabled={delText.trim() !== "刪除" || delBusy || activeMatches.length > 0}
            onClick={() => {
              setDelBusy(true);
              aah
                .deleteAccount()
                .then(
                  () => {
                    setDelOpen(false);
                    toast.success("帳戶已經刪除", { description: "多謝你用過啱啱好" });
                    navigate({ to: "/" });
                  },
                  (err) => toast.error(aahErrorText(err)),
                )
                .finally(() => setDelBusy(false));
            }}
            className="w-full h-12 rounded-2xl bg-red-700 text-white font-bold disabled:opacity-40"
          >
            {delBusy ? "刪除緊…" : "永久刪除我嘅帳戶"}
          </button>
        </div>
      </BottomSheet>
      <BottomSheet open={nickOpen} onClose={() => setNickOpen(false)} title="改暱稱">
        <form
          className="space-y-3 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!nickDraft.trim() || nickBlock || nicknameProblem(nickDraft)) return;
            setNickBusy(true);
            aah
              .changeNickname(nickDraft)
              .then(
                () => {
                  toast.success("已改暱稱");
                  setNickOpen(false);
                },
                (err) => toast.error(aahErrorText(err)),
              )
              .finally(() => setNickBusy(false));
          }}
        >
          {nickBlock ? (
            <div className="text-sm bg-amber-50 text-amber-900 border border-amber-200 rounded-2xl px-4 py-3">
              {nickBlock}
            </div>
          ) : (
            <>
              <input
                value={nickDraft}
                onChange={(e) => setNickDraft(e.target.value.slice(0, 12))}
                placeholder="暱稱，例如 阿明"
                className="w-full h-12 px-4 rounded-2xl border border-border bg-background outline-none text-base"
              />
              {nickDraft.trim() &&
                nickDraft.trim() !== user.nickname &&
                nicknameProblem(nickDraft) && (
                  <div className="text-xs text-destructive">{nicknameProblem(nickDraft)}</div>
                )}
            </>
          )}
          <ul className="text-xs text-muted-foreground space-y-0.5">
            <li>・最多 12 個字，30 日只可以改一次</li>
            <li>・有 post 開緊或者配對緊嗰陣唔改得，免得對方以為等錯人</li>
            <li>・唔可以用「啱啱好」「官方」「客服」呢類字，唔可以有電話號碼</li>
            <li>・已經發佈嘅 post 會保留舊名；完成次數跟帳戶，唔會因為改名而消失</li>
          </ul>
          {!nickBlock && (
            <button
              disabled={
                nickBusy ||
                !nickDraft.trim() ||
                nickDraft.trim() === user.nickname ||
                !!nicknameProblem(nickDraft)
              }
              className="w-full h-12 rounded-2xl bg-[#1a1a1a] text-white font-bold disabled:opacity-40"
            >
              {nickBusy ? "儲存緊…" : "儲存"}
            </button>
          )}
        </form>
      </BottomSheet>
      <MallPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        malls={malls}
        currentVerified={current.verified}
        hasTest={!!user.testMallId}
        onPick={(m) => {
          aah.updateUser({ testMallId: m.id });
          setPickerOpen(false);
        }}
        onClear={() => {
          aah.updateUser({ testMallId: null });
          setPickerOpen(false);
        }}
      />
    </AppLayout>
  );
}

/** 話我哋知：邊度唔好用、搵唔到嘢、有咩想加，我哋每個禮拜睇 */
function FeedbackCard({ registered, onRegister }: { registered: boolean; onRegister: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="bg-card rounded-2xl p-4 space-y-2" data-testid="feedback-card">
      <div className="font-bold flex items-center gap-1.5">
        <MessageSquareText className="w-4 h-4" />
        話我哋知
      </div>
      <p className="text-xs text-muted-foreground">
        邊度唔好用、搵唔到嘢、想加咩，直接講。我哋會逐條睇，用嚟改 app。
      </p>
      {registered ? (
        <>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 500))}
            rows={3}
            placeholder="例如：搵唔到點樣取消 post"
            aria-label="意見"
            className="w-full px-3 py-2.5 rounded-xl border border-border bg-background outline-none resize-none text-[15px]"
          />
          <button
            disabled={text.trim().length < 2 || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await aah.sendFeedback(text.trim(), window.location.pathname);
                setText("");
                toast.success("收到，多謝你！");
              } catch (e) {
                toast.error(aahErrorText(e));
              } finally {
                setBusy(false);
              }
            }}
            className="w-full h-11 rounded-xl bg-[#2B2433] text-white font-bold disabled:opacity-40 inline-flex items-center justify-center gap-2"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}傳送
          </button>
        </>
      ) : (
        <div className="flex gap-2">
          <button
            onClick={onRegister}
            className="flex-1 h-11 rounded-xl bg-[#2B2433] text-white font-bold text-sm"
          >
            登記咗就可以話我哋知
          </button>
          <a
            href="mailto:support@buytime.hk"
            className="h-11 px-3 rounded-xl border border-border text-sm font-bold grid place-items-center"
          >
            電郵
          </a>
        </div>
      )}
    </section>
  );
}

const HISTORY_PREVIEW = 5;

/** 紀錄分組：今日／尋日／11月23日（香港時間） */
function dayLabel(at: number, now: number): string {
  const key = (t: number) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10);
  const d = key(at);
  if (d === key(now)) return "今日";
  if (d === key(now - 86400_000)) return "尋日";
  const dt = new Date(at + 8 * 3600_000);
  return `${dt.getUTCMonth() + 1}月${dt.getUTCDate()}日`;
}
