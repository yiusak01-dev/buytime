import { whereLine } from "@/lib/aah/progress";
import { Fold, Stamp, initial } from "@/components/aah/Tix";
import { stampName, useStamps } from "@/lib/aah/stamps";
import { inboxTodo, useAdminInbox } from "@/lib/aah/adminInbox";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChevronRight, KeyRound, Loader2, LogOut, Pencil, ShieldAlert, Trash2 } from "lucide-react";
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
  // 已經約咗人嗰單，淨係顯示嗰張配對卡，唔好出兩張
  const shownPosts = myOpenPosts.filter((p) => !activeMatches.some((m) => m.postId === p.id));
  const waitingFor = posts.filter(
    (p) => p.status === "open" && p.leaveAt > now && p.authorId !== user.id && p.interests.some((i) => i.userId === user.id && i.status === "pending"),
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
        price: m.price as number | null | undefined,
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
      price: undefined as number | null | undefined,
    })),
  ].sort((x, y) => y.at - x.at);

  const banned = isBanned(user, now);
  // 最近一次紀錄（對方報冇出現／系統暫停）：48 小時內可以申訴
  const penaltyAt = user.penaltyAt ?? 0;
  // 只計今次紀錄之後提交嘅申訴（舊嘅申訴唔應該擋住今次）
  const appeal =
    user.appeal && penaltyAt && user.appeal.at >= penaltyAt - 60000 ? user.appeal : undefined;
  const recentRecord = !!penaltyAt && now - penaltyAt < 2 * DAY;
  const canAppeal = recentRecord && !appeal;
  const showPenalty = banned || recentRecord || (!!appeal && appeal.status === "pending");
  const mode = useAahMode();

  // 印花：永遠兩行六格 —— 最近儲到嘅，加你而家身處嘅商場
  const { stamps, districts, totalMalls, saved, total } = useStamps(malls);
  const hereName = current.mall ? stampName(current.mall.name) : null;
  const hereNew = !!hereName && !stamps.some((x) => x.key === hereName);
  const front = stamps.slice(0, hereNew ? 5 : 6);
  const inbox = useAdminInbox();
  const todo = inboxTodo(inbox);
  const sealed = districts.filter((d) => d.seal && d.full).length;

  return (
    <AppLayout>
      <header className="px-5 pt-[max(1.2rem,env(safe-area-inset-top))] pb-1 flex items-center gap-4">
        <span className="w-[60px] h-[60px] rounded-full bg-[#FDB801] grid place-items-center text-[25px] font-black shrink-0">
          {user.registered ? initial(user.nickname) : "?"}
        </span>
        {user.registered ? (
          <h1 className="text-[27px] font-black truncate">{user.nickname}</h1>
        ) : (
          <button
            onClick={() => setRegOpen(true)}
            className="h-[54px] px-6 rounded-full bg-[#094E3C] text-white text-[18px] font-black"
          >
            {user.signedIn ? "改個暱稱就用得" : "登記／登入"}
          </button>
        )}
      </header>

      <div className="px-4 pt-3 pb-10 space-y-3">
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

        {/* 管理：淨係管理員見到（伺服器決定） */}
        {inbox && (
          <Link
            to="/admin"
            className="flex items-center gap-3 rounded-[22px] bg-[#10352A] text-white px-5 min-h-[66px]"
            data-testid="admin-entry"
          >
            <ShieldAlert className="w-6 h-6 text-[#FEE64E] shrink-0" />
            <span className="flex-1">
              <span className="block text-[18px] font-black">管理</span>
              <span className="block text-[14px] text-[#CFE3DA]">淨係你見到</span>
            </span>
            <span
              className="h-9 px-3.5 rounded-full text-[15px] font-black grid place-items-center"
              style={todo ? { background: "#FDB801", color: "#10352A" } : { background: "#1C6350" }}
            >
              {todo ? `${todo} 個要處理` : "冇嘢等處理"}
            </span>
          </Link>
        )}

        {/* 進行中 */}
        {(activeMatches.length > 0 || shownPosts.length > 0 || waitingFor.length > 0) && (
          <section className="space-y-2">
            <h2 className="text-[20px] font-black px-1">進行中</h2>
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
                      <span className="text-xs font-bold text-[#C8432A]">
                        {(() => {
                          const gp =
                            m.scenario === "groupbuy"
                              ? posts.find((x) => x.id === m.postId)
                              : undefined;
                          if (gp?.needCount && m.participants.length < gp.needCount + 1)
                            return `未齊人・仲欠 ${gp.needCount + 1 - m.participants.length} 人`;
                          const ids = m.participants.map((x) => x.userId);
                          const allArrived = ids.every((id) => m.arrived[id]);
                          const allConfirmed = ids.every((id) => m.confirmedBy.includes(id));
                          if (allArrived) return "大家都到咗";
                          if (allConfirmed) return "約好見面";
                          if (now > m.meetAt) return m.confirmedBy.includes(user.id) ? "對方冇確認，未約成" : "過咗時間，未約成";
                          if (m.confirmedBy.includes(user.id)) return "等對方確認，唔好出發住";
                          return "未約好，等你確認";
                        })()}
                      </span>
                    </div>
                    <div className="font-bold mt-1 truncate">
                      {whereLine(m.mallName, m.shop, m.scenario)}
                      {/* 夾單未齊人仲未約見面，唔好顯示預設地點時間 */}
                      {(() => {
                        const gp =
                          m.scenario === "groupbuy"
                            ? posts.find((x) => x.id === m.postId)
                            : undefined;
                        return gp?.needCount && m.participants.length < gp.needCount + 1
                          ? ""
                          : `・${m.meetPlace} ${fmtClock(m.meetAt)}`;
                      })()}
                    </div>
                    <div className="text-[14px] text-muted-foreground">
                      {m.scenario === "groupbuy" ? "夾單" : m.authorId === user.id ? "你放嘅" : "你想要嘅"}
                      {m.price != null ? `・${m.price > 0 ? `$${m.price}` : "免費"}` : ""}・同{" "}
                      {m.participants
                        .filter((p) => p.userId !== user.id)
                        .map((p) => p.name)
                        .join("、")}
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                </Link>
              ))}
              {waitingFor.map((p) => (
                <Link
                  key={p.id}
                  to="/post/$postId"
                  params={{ postId: p.id }}
                  className="flex items-center gap-3 bg-card rounded-2xl p-4 shadow-[var(--shadow-card)] border-l-[6px]"
                  style={{ borderLeftColor: SCENARIOS[p.scenario].color }}
                  data-testid="waiting-for"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-[14px] font-bold text-[#C8432A]">等 {p.authorName} 揀你，唔好出發住</div>
                    <div className="font-bold mt-0.5 truncate">{whereLine(p.mallName, p.shop, p.scenario)}</div>
                    <div className="text-[14px] text-muted-foreground">你想要嘅・佢最遲 {fmtClock(p.leaveAt)} 揀</div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                </Link>
              ))}
              {shownPosts.map((p) => (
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
                      <span className="text-xs text-muted-foreground">
                        {p.interests.some((i) => i.status === "pending") ? "有人想要，等你揀" : "等緊有人接"}
                      </span>
                    </div>
                    <div className="font-bold mt-1 truncate">
                      {p.scenario === "parking" ? rowTitle(p) : p.shop}・{p.mallName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {p.interests.filter((i) => i.status === "pending").length} 人有興趣・
                      {fmtClock(p.leaveAt)} 落架
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                </Link>
              ))}
            </>
          </section>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-[24px] bg-[#094E3C] text-white px-5 py-4">
            <div className="text-[16px]">最多慳咗</div>
            <div className="text-[36px] font-black leading-tight text-[#FEE64E]">${saved}</div>
          </div>
          <div className="rounded-[24px] bg-card px-5 py-4">
            <div className="text-[16px]">成功交收</div>
            <div className="text-[36px] font-black leading-tight">
              {Math.max(total, user.completed)} 次
            </div>
          </div>
        </div>

        {/* 商場印花：喺邊個商場成功交收過就有，冇獎、冇排名 */}
        <section className="bg-card rounded-[26px] px-4 pt-4 pb-1" data-testid="stamps">
          <div className="flex items-baseline justify-between px-1 pb-3.5">
            <h2 className="text-[20px] font-black">商場印花</h2>
            <span className="text-[16px] font-bold text-[#14704F]">
              <b className="text-[25px] font-black">{stamps.length}</b>／{totalMalls}
            </span>
          </div>
          {front.length > 0 || hereNew ? (
            <div className="grid grid-cols-3 gap-y-3.5 justify-items-center">
              {front.map((x) => (
                <Stamp key={x.key} name={x.name} count={x.count} />
              ))}
              {hereNew && hereName && <Stamp name={hereName} count={0} here />}
            </div>
          ) : (
            <div className="grid grid-cols-3 justify-items-center">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="w-[94px] h-[94px] rounded-full border-[3px] border-dashed border-[#A9B8B0]"
                />
              ))}
            </div>
          )}
          <div className="text-[15px] text-muted-foreground text-center mt-3.5">
            {hereNew
              ? `喺${hereName}交收一次就有`
              : stamps.length === 0
                ? "個個商場都儲得，交收一次就有"
                : sealed > 0
                  ? `揭曉咗 ${sealed} 個地區印`
                  : "儲齊一區，揭曉隱藏印花"}
          </div>
          <Link
            to="/stamps"
            className="h-[52px] flex items-center justify-center gap-1.5 text-[18px] font-black"
          >
            {stamps.length ? "睇晒我啲印花" : "打開印花簿"}
            <ChevronRight className="w-5 h-5" strokeWidth={3} />
          </Link>
        </section>

        {/* 紀錄：一張卡、按日分組、預設淨係睇最近 5 個（好多就撳「睇晒」） */}
        {history.length > 0 && (
          <Fold title="紀錄" testid="history" right={`${history.length}`}>
            <div className="divide-y divide-border -mx-4">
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
                          {h.price != null ? `・約定 ${h.price > 0 ? `$${h.price}` : "免費"}` : ""}
                          {h.rated ? (h.rated === "up" ? "・👍" : "・👎") : ""}
                        </div>
                      </div>
                      <span
                        className={cn(
                          "text-xs shrink-0 px-2 py-0.5 rounded-full",
                          h.status === "completed"
                            ? "bg-[#E3F5EC] text-[#0B5C43]"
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
          </Fold>
        )}

        {/* 設定 */}
        <Fold title="通知">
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
            <span className="text-[16px]">去到商場，話我知有咩着數</span>
            <Switch
              checked={user.notifyOpportunities}
              onCheckedChange={(v) => aah.updateUser({ notifyOpportunities: v })}
            />
          </label>
        </Fold>

        {/* 安全：封鎖名單（舉報／封鎖喺 post 同配對畫面右上角） */}
        {user.registered && (
          <button
            onClick={() => setBlocksOpen(true)}
            className="w-full bg-card rounded-[20px] min-h-[54px] px-4 flex items-center justify-between text-[17px] font-bold shadow-[var(--shadow-card)]"
          >
            封鎖名單
            <ChevronRight className="w-5 h-5 text-muted-foreground" strokeWidth={2.6} />
          </button>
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
          <Fold title="帳戶">
            {user.email && <div className="text-[15px] text-muted-foreground">{user.email}</div>}
            {user.registered && (
              <button
                onClick={() => {
                  setNickDraft(user.nickname ?? "");
                  setNickOpen(true);
                }}
                className="w-full flex items-center gap-3 py-2.5 text-left"
              >
                <Pencil className="w-4 h-4 text-muted-foreground" />
                <span className="flex-1 text-[16px]">暱稱</span>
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
                <span className="flex-1 text-[16px]">改密碼</span>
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
              <span className="flex-1 text-[16px]">登出</span>
            </button>
            <button
              onClick={() => {
                setDelText("");
                setDelOpen(true);
              }}
              className="w-full flex items-center gap-3 py-2.5 text-left text-destructive"
            >
              <Trash2 className="w-4 h-4" />
              <span className="flex-1 text-[16px]">刪除帳戶</span>
            </button>
          </Fold>
        )}

        <FeedbackCard registered={user.registered} onRegister={() => setRegOpen(true)} />

        <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-[15px] text-muted-foreground [&>a]:h-10 [&>a]:grid [&>a]:place-items-center">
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
              className="w-full h-12 rounded-2xl bg-[#094E3C] text-white font-bold disabled:opacity-40"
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
    <Fold title="話我哋知邊度唔好用" testid="feedback-card">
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
            className="w-full h-11 rounded-xl bg-[#094E3C] text-white font-bold disabled:opacity-40 inline-flex items-center justify-center gap-2"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}傳送
          </button>
        </>
      ) : (
        <div className="flex gap-2">
          <button
            onClick={onRegister}
            className="flex-1 h-11 rounded-xl bg-[#094E3C] text-white font-bold text-sm"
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
    </Fold>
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
