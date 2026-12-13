import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, MapPin, Clock, Flag, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PushPrompt } from "@/components/aah/PushPrompt";
import { BottomSheet, Chip, DemoBadge, ScenarioTag } from "@/components/aah/ui";
import {
  aah,
  aahErrorText,
  useAahLive,
  useAahMode,
  useAahState,
  CHAT_CLOSE_AFTER_MIN,
  HANDOVER_AUTO_MIN,
} from "@/lib/aah/store";
import { geoStore } from "@/lib/aah/geo";
import { useAahMalls } from "@/lib/aah/malls";
import { useDocVisible } from "@/lib/aah/visible";
import { done } from "@/lib/aah/notify";
import { useCurrentMall, useNow, fmtClock, fmtLeft } from "@/lib/aah/geo";
import { LATE_GRACE_MIN, CANCEL_GRACE_MIN, cancelIsLate } from "@/lib/aah/enroute";
import { PENALTY_RULE, pauseDays } from "@/lib/aah/penalty";
import { SCENARIOS, payLabel, authorRole } from "@/lib/aah/scenarios";
import { ReportBlockSheet } from "@/components/aah/ReportBlockSheet";
import { rowTitle } from "@/components/aah/FeedRow";
import { ScenarioTips } from "@/components/aah/ScenarioTips";
import { ParkingHandover } from "@/components/aah/ParkingHandover";
import { CONTACT_RE, CONTACT_WARNING } from "@/lib/aah/rules";
import { logEvent } from "@/lib/aah/track";
import type { Match } from "@/lib/aah/types";
import { BottomBar } from "@/components/aah/BottomBar";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/match/$matchId")({
  head: () => ({ meta: [{ title: "配對 · 啱啱好" }] }),
  component: MatchPage,
});

const MIN = 60000;
/** 約好時間之後等幾耐先可以報「對方冇出現」（遲一兩分鐘唔使嗌交） */
const NO_SHOW_GRACE_MIN = 5;
/** 偵測交換電話／其他通訊 app */

function MatchPage() {
  const { matchId } = Route.useParams();
  const navigate = useNavigate();
  const { matches, user, posts } = useAahState();
  const { malls } = useAahMalls();
  const current = useCurrentMall(malls);
  const now = useNow(5000);
  const m = matches.find((x) => x.id === matchId);
  // 開住配對畫面：對方傳訊息／撳「我到咗」即刻見到
  useAahLive("match", matchId, !m || m.status === "active");
  // 標題講清楚係咩（例如「可換 3 個鐘泊車」），唔好淨係寫「停車場」
  const matchPost = m ? posts.find((p) => p.id === m.postId) : undefined;
  const matchTitle = matchPost
    ? rowTitle(matchPost)
    : m?.scenario === "parking"
      ? "泊車單"
      : (m?.shop ?? "");

  const [noShowAsk, setNoShowAsk] = useState<string | null>(null);
  const [warnOpen, setWarnOpen] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [text, setText] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [releaseAsk, setReleaseAsk] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [confirmDone, setConfirmDone] = useState(false);
  const doneShownAt = useRef(0);
  const lastSent = useRef<{ text: string; at: number } | null>(null);

  // 有新訊息先自動捲落去（第一次打開唔捲，等用家先睇到見面資料）
  const seenMsgs = useRef<number | null>(null);
  useEffect(() => {
    const n = m?.messages.length;
    if (n == null) return;
    if (seenMsgs.current != null && n > seenMsgs.current)
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    seenMsgs.current = n;
  }, [m?.messages.length]);

  const everyoneHere = !!m && m.participants.length > 0 && m.participants.every((p) => m.arrived[p.userId]);
  useEffect(() => {
    if (everyoneHere) doneShownAt.current = Date.now();
  }, [everyoneHere]);
  useEffect(() => {
    if (!confirmDone) return;
    const t = setTimeout(() => setConfirmDone(false), 5000);
    return () => clearTimeout(t);
  }, [confirmDone]);

  // 已讀：開住畫面就話對方知睇咗；我最後一句對方睇咗就顯示「已讀」
  const lastOther = m?.messages.filter((x) => x.from !== "system" && x.from !== user.id).at(-1);
  const myRead = m?.readAt?.[user.id] ?? 0;
  const markedRef = useRef<string | null>(null);
  const visible = useDocVisible();
  useEffect(() => {
    if (!m || m.status !== "active" || !lastOther || lastOther.at <= myRead || !visible) return;
    if (markedRef.current === lastOther.id) return;
    markedRef.current = lastOther.id;
    aah.markRead("match", m.id);
  }, [m?.id, m?.status, lastOther?.id, lastOther?.at, myRead, visible]); // eslint-disable-line react-hooks/exhaustive-deps
  // 對方（全部人）睇過呢個時間之前嘅訊息未
  const readByAll = (at: number) =>
    !!m?.readAt &&
    m.participants.filter((p) => p.userId !== user.id).every((p) => (m.readAt?.[p.userId] ?? 0) >= at);

  const others = useMemo(
    () => (m ? m.participants.filter((p) => p.userId !== user.id) : []),
    [m, user.id],
  );
  const mode = useAahMode();

  if (!m || !m.participants.some((p) => p.userId === user.id)) {
    return (
      <AppLayout hideNav>
        <div className="p-8 text-center space-y-3">
          <div className="text-4xl">🤷</div>
          <div className="font-bold">搵唔到呢個配對</div>
          <Link
            to="/me"
            className="inline-block h-11 px-5 leading-[44px] rounded-2xl bg-[#1a1a1a] text-white font-bold"
          >
            返去我的配對
          </Link>
        </div>
      </AppLayout>
    );
  }

  const s = SCENARIOS[m.scenario];
  const active = m.status === "active";
  const iConfirmed = m.confirmedBy.includes(user.id);
  const allConfirmed = m.participants.every((p) => m.confirmedBy.includes(p.userId));
  // 多人夾單未齊人：可以傾偈，但未開始約見面／報到／冇出現計時
  const groupPost = m.scenario === "groupbuy" ? posts.find((p) => p.id === m.postId) : undefined;
  const groupLeft = groupPost?.needCount ? Math.max(0, groupPost.needCount + 1 - m.participants.length) : 0;
  const iArrived = !!m.arrived[user.id];
  const pastMeet = now > m.meetAt;
  const chatClosed = !active && now - (m.endedAt ?? now) > CHAT_CLOSE_AFTER_MIN * MIN;
  const missing = others.filter((o) => !m.arrived[o.userId]);
  // 全部人到齊：對話照開，交收完成先撳「交收完成」（冇人撳就自動完成）
  const allArrived = m.participants.every((p) => !!m.arrived[p.userId]);
  const lastArrival = Math.max(0, ...m.participants.map((p) => m.arrived[p.userId] ?? 0));
  const inMall = current.mall?.id === m.mallId;

  function guardedSend(t: string) {
    // 打咗電話、email、WhatsApp、IG 呢類：照樣傳，但提醒一句
    if (CONTACT_RE.test(t)) {
      toast.warning(CONTACT_WARNING, { duration: 6000 });
      logEvent("contact_warned");
    }
    // 防連撳：同一句 5 秒內唔重複發送
    const now2 = Date.now();
    if (lastSent.current && lastSent.current.text === t && now2 - lastSent.current.at < 5000)
      return;
    lastSent.current = { text: t, at: now2 };
    void act(aah.sendMessage(m!.id, t));
  }

  // 臨時取消：對方已經到咗而自己未到；或者去緊嘅配對過咗頭 2 分鐘、去緊嘅人仲未到
  const lateIfCancel = cancelIsLate(m, user.id, now);
  const otherWaiting = !iArrived && others.some((o) => m.arrived[o.userId]);
  const enRouteLate = lateIfCancel && !otherWaiting;
  const iAmEnRoute = m.enRouteUser === user.id;
  const enRouteMins = Math.max(1, Math.round((now - m.createdAt) / MIN));
  const cancelledByOther = m.status === "cancelled" && !!m.cancelledBy && m.cancelledBy !== user.id;
  const alternatives = posts.filter(
    (p) =>
      p.mallId === m.mallId &&
      p.scenario === m.scenario &&
      p.status === "open" &&
      p.leaveAt > now &&
      p.authorId !== user.id &&
      p.id !== m.postId,
  );

  async function act(p: Promise<unknown>, ok?: string) {
    try {
      await p;
      if (ok) done(ok);
    } catch (e) {
      toast.error(aahErrorText(e));
    }
  }

  async function arrive() {
    if (!inMall) {
      toast.error(`GPS 未確認你喺 ${m!.mallName}`, { description: "去到見面地點再撳" });
      return;
    }
    const g = geoStore.get();
    try {
      const r = await aah.arrive(m!.id, {
        coords: g.lat != null && g.lng != null ? { lat: g.lat, lng: g.lng } : undefined,
      });
      if (r === "completed") toast.success("見到面喇！已完成");
      else if (r === "all_arrived")
        done("兩位都到咗", "交收完成之後撳「交收完成」");
      else done("已通知對方你到咗", "喺對話講吓你喺邊、著咩，方便對方搵你");
    } catch (e) {
      toast.error(aahErrorText(e));
    }
  }

  const presets = m.enRouteUser
    ? m.enRouteUser === user.id
      ? ["出發咗", "塞車，遲 5 分鐘", "就到", "唔好意思，有急事", `喺${m.meetPlace}等`]
      : [`喺${m.meetPlace}等`, "唔使急，慢慢嚟", "到咗未？", "唔好意思，有急事"]
    : [
        `喺${m.meetPlace}等`,
        "我 5 分鐘到",
        "你喺幾樓？",
        "附近有咩舖頭？",
        "我 10 分鐘到",
        "我遲 2 分鐘",
        "搵唔到你",
        "唔好意思，有急事",
      ];

  // 我去緊：對方講咗幾點到
  const enRouteName = m.enRouteUser
    ? (m.participants.find((p) => p.userId === m.enRouteUser)?.name ?? "對方")
    : null;
  const graceEnd = m.etaAt ? m.etaAt + LATE_GRACE_MIN * MIN : null;
  const showEnRoute = active && !!m.enRouteUser && !!m.etaAt && !m.arrived[m.enRouteUser];

  async function releaseLate() {
    try {
      const st = await aah.releaseLate(m!.id);
      toast.success(st === "open" ? "已取消，個 post 重新放出" : "已取消（個 post 已經過咗時間）");
      if (st === "open") navigate({ to: "/post/$postId", params: { postId: m!.postId } });
    } catch (e) {
      toast.error(aahErrorText(e));
    } finally {
      setReleaseAsk(false);
    }
  }

  return (
    <AppLayout hideNav>
      <header className="sticky top-0 z-30 bg-background/95 backdrop-blur px-4 pt-4 pb-3 border-b border-border/60">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate({ to: "/me" })}
            aria-label="返回"
            className="w-11 h-11 -ml-2 grid place-items-center rounded-full hover:bg-accent"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <ScenarioTag scenario={m.scenario} />
              <span className="text-xs text-muted-foreground truncate">{m.mallName}</span>
            </div>
            <div className="font-black text-base truncate mt-0.5">
              {matchTitle}・
              {m.price == null
                ? "夾單"
                : m.price === 0
                  ? "免費"
                  : m.scenario === "dining"
                    ? `多謝金 $${m.price}`
                    : `$${m.price}`}
            </div>
          </div>
          {others.length > 0 && (
            <button
              onClick={() => setReportOpen(true)}
              aria-label="舉報或封鎖"
              className="w-9 h-9 grid place-items-center rounded-full hover:bg-accent text-muted-foreground"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      <div className="px-4 pt-4 pb-4 space-y-4">
        {/* 狀態 */}
        {m.status === "completed" && (
          <div className="bg-[#E3F5EC] text-[#1d6b47] rounded-2xl p-4 flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <div>
              <div>今次交收完成</div>
              <div className="text-xs font-normal">有問題仍然可以撳右上角旗仔舉報。</div>
            </div>
          </div>
        )}
        {m.status === "cancelled" && (
          <div className="bg-card rounded-2xl p-4 space-y-3">
            <div className="font-bold">{cancelledByOther ? "對方取消咗配對" : "配對已取消"}</div>
            {cancelledByOther && m.lateCancel && iArrived && (
              <div className="text-sm text-muted-foreground">
                你已經到咗，對方先取消。已經記錄咗對方一次臨時取消。
              </div>
            )}
            {m.cancelledBy === user.id && m.lateCancel && (
              <div className="text-sm text-amber-800">對方已經到咗先取消，記咗一次臨時取消。</div>
            )}
            {cancelledByOther && (
              <Link
                to="/"
                search={{ cat: m.scenario }}
                className="flex items-center justify-between rounded-xl bg-[#FFF6D6] px-4 py-3 text-sm font-bold"
              >
                <span>
                  {alternatives.length > 0
                    ? `${m.mallName}仲有 ${alternatives.length} 個${SCENARIOS[m.scenario].label}`
                    : `睇吓${m.mallName}仲有咩`}
                </span>
                <span>→</span>
              </Link>
            )}
          </div>
        )}
        {m.status === "noshow" &&
          (!m.arrived[user.id] &&
          !(user.bannedUntil && user.bannedUntil > now) &&
          user.appeal?.status === "approved" ? (
            <div className="bg-[#E3F5EC] text-[#1d6b47] rounded-2xl p-4 space-y-1">
              <div className="font-black">申訴成功</div>
              <div className="text-sm">已經撤銷呢次冇出現紀錄。</div>
            </div>
          ) : !m.arrived[user.id] ? (
            // 報告人一定撳咗「我到咗」，所以未到嘅就係被報告嘅人
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-2">
              <div className="font-black text-red-900">對方報告你冇出現</div>
              <div className="text-sm text-red-900">
                {user.bannedUntil && user.bannedUntil > now
                  ? `暫停配對到 ${new Date(user.bannedUntil).toLocaleString("zh-HK", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}。`
                  : "第一次只係提醒，唔會暫停。"}
                如果有誤會（例如電話冇電、停車場收唔到 GPS），可以喺 48 小時內申訴。
              </div>
              <Link
                to="/me"
                className="flex items-center justify-center h-11 rounded-2xl bg-red-700 text-white font-bold"
              >
                去申訴
              </Link>
            </div>
          ) : (
            <div className="bg-red-50 text-red-800 rounded-2xl p-4 font-bold">
              已記錄對方冇出現，配對已結束
            </div>
          ))}

        {/* 我去緊：倒數，同遲到時取消並重新放出 */}
        {showEnRoute &&
          m.etaAt &&
          graceEnd &&
          (m.enRouteUser === user.id ? (
            <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-2xl p-4 space-y-1">
              <div className="font-bold">你講咗 {fmtClock(m.etaAt)} 前到</div>
              <div className="text-sm">
                {now < m.etaAt ? `${fmtLeft(m.etaAt - now)}。` : "已經過咗講好嘅時間。"}
                到咗見面地點撳「我到咗」。過咗 {fmtClock(graceEnd)}{" "}
                都未到，對方可以取消，會記你一次遲到（唔當取消）。
              </div>
            </div>
          ) : (
            <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-2xl p-4 space-y-2">
              <div className="font-bold">
                {enRouteName} 去緊，講咗 {fmtClock(m.etaAt)} 前到
              </div>
              <div className="text-sm">
                {now < m.etaAt
                  ? `${fmtLeft(m.etaAt - now)}。`
                  : now < graceEnd
                    ? `遲咗少少。${fmtClock(graceEnd)} 都未到，你可以取消並重新放出。`
                    : "已經過咗講好嘅時間 5 分鐘。"}
              </div>
              {now >= graceEnd &&
                (!iArrived ? (
                  <div className="text-xs">你撳咗「我到咗」之後，就可以取消並重新放出個 post。</div>
                ) : releaseAsk ? (
                  <div className="space-y-2">
                    <div className="text-xs">
                      確定？會記 {enRouteName} 一次遲到，個 post 重新放出，之前有興趣嘅人可以再睇。
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => void releaseLate()}
                        className="flex-1 h-11 rounded-2xl bg-[#1a1a1a] text-white font-bold"
                      >
                        確定取消
                      </button>
                      <button
                        onClick={() => setReleaseAsk(false)}
                        className="flex-1 h-11 rounded-2xl border border-amber-300 font-bold"
                      >
                        再等等
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setReleaseAsk(true)}
                    className="w-full h-11 rounded-2xl bg-[#1a1a1a] text-white font-bold"
                  >
                    對方遲到・取消並重新放出
                  </button>
                ))}
            </div>
          ))}

        {/* 去到邊一步：配對咗唔等於交收完，一眼睇到下一步做咩 */}
        {(m.status === "active" || m.status === "completed") && (
          <MatchSteps
            step={
              m.status === "completed" ? 4 : allArrived ? 3 : allConfirmed ? 2 : 1
            }
            parking={m.scenario === "parking"}
            iConfirmed={iConfirmed}
            iArrived={iArrived}
            pastMeet={pastMeet}
            groupLeft={groupLeft}
          />
        )}

        {/* 見面地點時間 */}
        <div
          className={cn(
            "bg-card rounded-2xl p-4 space-y-3 shadow-[var(--shadow-card)]",
            active && groupLeft > 0 && "hidden",
          )}
        >
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-muted-foreground">見面</div>
            {allConfirmed ? (
              <span className="text-xs font-bold text-[#2E9E6A]">雙方已確認</span>
            ) : iConfirmed ? (
              <span className="text-xs text-muted-foreground">等對方確認</span>
            ) : null}
          </div>
          <div className="flex items-center gap-2 text-lg font-black">
            <MapPin className="w-5 h-5 text-[#E8642A]" />
            {m.meetPlace}
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Clock className="w-4 h-4 text-muted-foreground" />
            {fmtClock(m.meetAt)}
            {pastMeet && active ? "（已經過咗約定時間）" : ""}
          </div>
          {active && groupLeft === 0 && !allConfirmed && pastMeet && (
            // 約好嘅時間已經過咗：唔俾確認舊時間（費事一確認就即刻被報冇出現），揀個新時間
            <div className="space-y-2" data-testid="meet-expired">
              <div className="text-sm font-bold text-[#B3261E]">原定時間已經過咗，重新約個時間</div>
              <div className="flex gap-2">
                {[5, 10, 15].map((mins) => (
                  <button
                    key={mins}
                    onClick={() =>
                      aah
                        .changeMeet(m.id, m.meetPlace, Date.now() + mins * MIN)
                        .catch((e) => toast.error(aahErrorText(e)))
                    }
                    className="flex-1 h-11 rounded-2xl bg-[#F5C518] text-[#1a1a1a] font-bold"
                  >
                    {mins} 分鐘後
                  </button>
                ))}
              </div>
              <button onClick={() => setChangeOpen(true)} className="text-xs underline text-muted-foreground">
                改地點／自己揀時間
              </button>
            </div>
          )}
          {active && groupLeft === 0 && !iConfirmed && !pastMeet && (
            <div className="flex gap-2">
              <button
                onClick={() => setWarnOpen(true)}
                className="flex-1 h-11 rounded-2xl bg-[#F5C518] text-[#1a1a1a] font-bold"
              >
                OK，就喺度見
              </button>
              <button
                onClick={() => setChangeOpen(true)}
                className="flex-1 h-11 rounded-2xl border border-border font-bold"
              >
                改地點／時間
              </button>
            </div>
          )}
          {active && iConfirmed && (
            <button
              onClick={() => setChangeOpen(true)}
              className="text-xs underline text-muted-foreground"
            >
              改地點／時間
            </button>
          )}
        </div>

        {/* 過咗約定時間：對方到咗未？ */}
        {active && now > m.meetAt + NO_SHOW_GRACE_MIN * MIN && iArrived && missing.length > 0 && (
          <div className="bg-[#FFF6D6] border border-[#F5C518] rounded-2xl p-4 space-y-3">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              對方到咗未？
            </div>
            {missing.map((o) => (
              <div key={o.userId} className="flex items-center gap-2">
                <div className="flex-1 text-sm font-semibold">{o.name}</div>
                <button
                  onClick={() => act(aah.arrive(m.id, { userId: o.userId }))}
                  className="h-9 px-3 rounded-full bg-[#1a1a1a] text-white text-sm font-bold"
                >
                  到咗喇
                </button>
                {o.userId === m.enRouteUser ? (
                  <span className="text-xs text-muted-foreground max-w-[7rem] leading-tight">
                    未到：用上面「取消並重新放出」
                  </span>
                ) : m.confirmedBy.includes(o.userId) ? (
                  <button
                    onClick={() => {
                      if (noShowAsk !== o.userId) {
                        setNoShowAsk(o.userId);
                        return;
                      }
                      setNoShowAsk(null);
                      void act(
                        aah.reportNoShow(m.id, o.userId),
                        "已記錄對方冇出現；佢有誤會可以申訴。",
                      );
                    }}
                    className={
                      noShowAsk === o.userId
                        ? "h-9 px-3 rounded-full bg-red-600 text-white text-xs font-bold max-w-[9rem] leading-tight"
                        : "h-9 px-3 rounded-full border border-border text-sm font-semibold"
                    }
                  >
                    {noShowAsk === o.userId ? "確定冇出現？再撳一下" : "對方冇出現"}
                  </button>
                ) : (
                  <span className="text-xs text-muted-foreground max-w-[7rem] leading-tight">
                    對方未確認見面，唔使等可以直接取消
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
        {active && allConfirmed && groupLeft === 0 && pastMeet && !iArrived && now - m.meetAt > 10 * MIN && (
          <div className="text-xs bg-amber-50 text-amber-900 rounded-xl px-3 py-2">
            你仲未撳「我到咗」。如果已經見咗面，記得撳。
          </div>
        )}

        {/* 對話：擺喺見面安排之後，唔使碌過晒啲提示先見到 */}
        <div className="space-y-2" data-testid="chat">
          <div className="text-xs font-bold text-muted-foreground px-1">
            同 {others.map((o) => o.name).join("、")} 嘅對話
          </div>
          {m.messages
            // 夾單未齊人：「配對成功！確認見面…」嗰句未啱用，齊人先顯示
            .filter((msg) => !(groupLeft > 0 && msg.from === "system" && msg.text.startsWith("配對成功")))
            .map((msg) =>
            msg.from === "system" ? (
              <div key={msg.id} className="text-center text-xs text-muted-foreground px-6">
                {msg.text}
              </div>
            ) : (
              <div
                key={msg.id}
                className={cn("flex items-end gap-1.5", msg.from === user.id ? "justify-end" : "justify-start")}
              >
                {/* 已讀：好似 LINE 咁，自己每句旁邊細細隻字 */}
                {msg.from === user.id && readByAll(msg.at) && (
                  <span className="text-[10px] text-muted-foreground shrink-0 pb-0.5" data-testid="read-mark">
                    已讀
                  </span>
                )}
                <div
                  className={cn(
                    "px-3 py-2 rounded-2xl text-sm max-w-[78%]",
                    msg.from === user.id
                      ? "bg-[#1a1a1a] text-white"
                      : "bg-card shadow-[var(--shadow-card)]",
                  )}
                >
                  {msg.from !== user.id && m.participants.length > 2 && (
                    <div className="text-[10px] font-bold opacity-60">
                      {m.participants.find((p) => p.userId === msg.from)?.name}
                    </div>
                  )}
                  {msg.text}
                </div>
              </div>
            ),
          )}
          {/* scroll-mb：捲落嚟時唔好俾底部嗰排掣遮住 */}
          <div ref={bottomRef} className="scroll-mb-52" />
        </div>

        {/* 見面：邊個到咗（認人靠對話講）；夾單未齊人唔使報到 */}
        {active && groupLeft === 0 && (
          <div
            className="bg-card rounded-2xl p-4 shadow-[var(--shadow-card)] space-y-2"
            data-testid="arrival-status"
          >
            <div className="text-xs font-bold text-muted-foreground">到場情況</div>
            {[...others, { userId: user.id, name: "你" }].map((o) => (
              <div key={o.userId} className="flex items-center justify-between text-sm">
                <span className="font-bold">{o.name}</span>
                {m.arrived[o.userId] ? (
                  <span className="text-[12px] font-bold text-[#2E9E6A]">已報到</span>
                ) : (
                  <span className="text-[12px] text-muted-foreground">未報到</span>
                )}
              </div>
            ))}
            <div className="text-xs text-muted-foreground leading-snug">
              {allArrived
                ? `兩位都到咗。交收完成之後撳「交收完成」；冇人撳，${HANDOVER_AUTO_MIN} 分鐘後（${fmtClock(lastArrival + HANDOVER_AUTO_MIN * MIN)}）會自動完成。`
                : `搵唔到對方？喺下面講你喺邊、著咩衫。如果你到咗，過咗 ${fmtClock(m.meetAt + NO_SHOW_GRACE_MIN * MIN)}（約好時間後 ${NO_SHOW_GRACE_MIN} 分鐘）對方都未報到，可以撳「對方冇出現」。`}
            </div>
          </div>
        )}

        {active && <PushPrompt reason="對方傳訊息、到咗、取消，都會即刻通知你。" />}

        {/* 點樣交收：收埋，一行摘要 + 撳開睇晒 */}
        {active &&
          (m.scenario === "parking" ? (
            <ParkingHandover mall={malls.find((x) => x.id === m.mallId)} collapsible />
          ) : (
            <div className="bg-card rounded-2xl px-4 py-3 text-sm shadow-[var(--shadow-card)]" data-testid="handover-howto">
              <span className="font-bold">點樣交收：</span>
              {s.handoverHint}
            </div>
          ))}
        {/* 俾錢：防呃錢嗰句永遠見到，其餘撳開睇 */}
        {active && m.price != null && m.price > 0 && (
          <details className="bg-card rounded-2xl px-4 py-3 text-sm group shadow-[var(--shadow-card)]" data-testid="pay-tips">
            <summary className="cursor-pointer list-none">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">俾錢</span>
                <span className="text-xs text-muted-foreground group-open:hidden">仲有 4 點</span>
              </div>
              <div className="pt-1 font-semibold text-[#B3261E]">
                {m.scenario === "parking" ? "換到泊車先俾錢" : "見面攞到先俾錢"}，唔好預先轉數
              </div>
            </summary>
            <div className="pt-2 space-y-1.5">
              {m.payMethods.some((p) => p !== "cash") && (
                <div>
                  ・用 {payLabel(m.payMethods.filter((p) => p !== "cash"))}：要嘅人掃放嘅人個收款 QR
                  code，唔使交換電話
                </div>
              )}
              <div>・收錢嗰個：打開自己個收款 app 睇清楚真係收到錢，唔好淨係睇截圖</div>
              <div>・俾錢有爭議：先睇返自己嘅付款紀錄，唔好重複俾錢；撳右上角旗仔舉報</div>
              <div>・講好 ${m.price} 就係 ${m.price}。臨時要加錢，撳右上角旗仔舉報</div>
            </div>
          </details>
        )}
        {m.scenario === "groupbuy" && (
          <div className="bg-card rounded-2xl p-4 text-sm">
            🛍 見面一齊去收銀處，各自俾自己嗰份。
          </div>
        )}

        {/* 呢類交收要留意嘅規則（按我係俾嘢定接收） */}
        {active &&
          (() => {
            const dir = posts.find((p) => p.id === m.postId)?.direction ?? "have";
            const iAmAuthor = m.authorId === user.id;
            const role =
              m.scenario === "groupbuy"
                ? iAmAuthor
                  ? "giver"
                  : "taker"
                : iAmAuthor
                  ? authorRole(dir)
                  : authorRole(dir) === "giver"
                    ? "taker"
                    : "giver";
            // 收埋：商場條件同其他注意事項，想睇先撳開（上面「點樣交收」同下面「俾錢」已經講咗重點）
            return (
              !active ? null : <details className="bg-card rounded-2xl px-4 py-3 group">
                <summary className="text-sm font-bold cursor-pointer list-none flex items-center justify-between">
                  {m.scenario === "parking" ? `${m.mallName} 換泊車條件同注意事項` : "注意事項"}
                  <span className="text-xs text-muted-foreground group-open:hidden">撳開睇</span>
                </summary>
                <div className="pt-2">
                  <ScenarioTips
                    scenario={m.scenario}
                    role={role}
                    mall={malls.find((x) => x.id === m.mallId)}
                  />
                </div>
              </details>
            );
          })()}

        {active && mode === "local" && (
          <details className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-sm">
            <summary className="font-semibold text-amber-900">示範控制</summary>
            <div className="pt-3 space-y-2">
              <button
                onClick={() => aah.demoPartnerArrives(m.id)}
                className="w-full h-10 rounded-xl bg-white border border-amber-300 font-semibold"
              >
                模擬對方到咗
              </button>
              <button
                onClick={() => aah.demoPartnerReportsMe(m.id)}
                className="w-full h-10 rounded-xl bg-white border border-amber-300 font-semibold"
              >
                模擬對方報我冇出現
              </button>
            </div>
          </details>
        )}
      </div>

      {/* 底部：預設訊息 + 我到咗 */}
      <BottomBar>
          {chatClosed ? (
            <div className="text-center text-sm bg-card rounded-2xl py-4 text-muted-foreground">
              對話已關閉
            </div>
          ) : !active ? (
            <div className="text-center text-xs bg-card rounded-2xl py-3 text-muted-foreground">
              配對已結束，{fmtClock((m.endedAt ?? now) + CHAT_CLOSE_AFTER_MIN * MIN)} 之前仲睇得返對話；有問題盡快撳右上角旗仔舉報
            </div>
          ) : (
            <>
              <div className="flex gap-2 overflow-x-auto scrollbar-hide">
                {presets.map((t) => (
                  <button
                    key={t}
                    onClick={() => guardedSend(t)}
                    className="shrink-0 h-10 px-3 rounded-full border border-border bg-card text-sm font-semibold"
                  >
                    {t}
                  </button>
                ))}
              </div>
              {/* 打字欄長期顯示，唔使再撳掣打開 */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!text.trim()) return;
                  guardedSend(text.trim().slice(0, 80));
                  setText("");
                }}
                className="flex gap-2"
              >
                <input
                  value={text}
                  maxLength={80}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="打少少字（喺 app 傾就夠，唔使留電話）"
                  className="flex-1 h-10 px-3 rounded-full border border-border bg-card outline-none text-base"
                />
                <button className="h-10 px-4 rounded-full bg-[#1a1a1a] text-white text-sm font-bold">
                  傳送
                </button>
              </form>
              <div className="flex gap-2">
                {allArrived ? (
                  <button
                    onClick={() => {
                      // 「我到咗」撳完個掣即刻變「交收完成」，好易撳多下：啱啱出現嘅 1.5 秒唔理，第一下只係問確認
                      if (Date.now() - doneShownAt.current < 1500) return;
                      if (!confirmDone) {
                        setConfirmDone(true);
                        return;
                      }
                      setConfirmDone(false);
                      void act(aah.completeHandover(m.id));
                    }}
                    className={cn(
                      "flex-1 h-14 rounded-2xl text-white font-black shadow-lg",
                      confirmDone ? "bg-[#1d6b47] text-sm" : "bg-[#2E9E6A] text-base",
                    )}
                    data-testid="handover-done"
                  >
                    {confirmDone ? (m.scenario === "groupbuy" ? "買完？再撳一下確認" : (m.price ?? 0) > 0 ? "攞到嘢、俾咗錢？再撳一下確認" : "攞到嘢？再撳一下確認") : "交收完成"}
                  </button>
                ) : groupLeft > 0 ? (
                  // 夾單未齊人：唔使報到，淨係講等緊人
                  <div className="flex-1 h-14 rounded-2xl bg-muted grid place-items-center text-sm font-bold text-muted-foreground">
                    等緊人齊（仲欠 {groupLeft} 人）
                  </div>
                ) : (
                  <button
                    onClick={arrive}
                    disabled={iArrived}
                    // 黃色只俾「而家最重要嗰一步」：未約好見面之前，主角係上面「OK，就喺度見」
                    className={cn(
                      "flex-1 h-14 rounded-2xl font-black text-base disabled:opacity-60",
                      allConfirmed
                        ? "bg-[#F5C518] text-[#1a1a1a] shadow-lg"
                        : "bg-card border border-border text-[#1a1a1a]",
                    )}
                  >
                    {iArrived ? "已撳我到咗，等緊對方" : "我到咗"}
                  </button>
                )}
                <button
                  onClick={() => setCancelOpen(true)}
                  className="h-14 px-4 rounded-2xl border border-border bg-card text-sm font-semibold leading-tight"
                >
                  {allArrived ? <>取消<br />今次交收</> : "取消"}
                </button>
              </div>
            </>
          )}
      </BottomBar>

      {/* 確認見面：冇出現警告 */}
      <BottomSheet open={warnOpen} onClose={() => setWarnOpen(false)} title="確認見面之前">
        <div className="space-y-4 pb-2">
          <div className="bg-red-50 text-red-900 rounded-2xl p-4 text-sm space-y-2">
            <div className="font-black flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              約好就盡量準時到
            </div>
            <div>真係去唔到，記得喺對話講聲或者撳「取消」。</div>
            <div>無故冇出現：{PENALTY_RULE}</div>
            {m.enRouteUser ? (
              <div>
                配對咗 {CANCEL_GRACE_MIN}{" "}
                分鐘之後，去緊嘅人仲喺路上，邊個無故取消都會記一次臨時取消；去緊嘅人遲到 {LATE_GRACE_MIN}{" "}
                分鐘，對方可以取消，記一次遲到。
              </div>
            ) : (
              <div>有急事？喺約定時間（{fmtClock(m.meetAt)}）之前撳「取消」，唔會被罰。</div>
            )}
            <div>
              覺得被誤會（例如電話冇電、停車場收唔到 GPS），可以喺 48 小時內喺「我的」申訴。
            </div>
          </div>
          <button
            onClick={() => {
              setWarnOpen(false);
              void act(aah.confirmMeet(m.id));
            }}
            className="w-full h-12 rounded-2xl bg-[#1a1a1a] text-white font-bold"
          >
            我明白，確認見面
          </button>
        </div>
      </BottomSheet>

      <ChangeMeetSheet open={changeOpen} onClose={() => setChangeOpen(false)} match={m} />

      <BottomSheet open={cancelOpen} onClose={() => setCancelOpen(false)} title={allArrived ? "取消今次交收" : "取消配對"}>
        <div className="space-y-2 pb-2">
          {lateIfCancel ? (
            <div className="bg-red-50 text-red-900 rounded-2xl p-4 text-sm space-y-1.5">
              <div className="font-black flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                {!enRouteLate
                  ? "對方已經到咗等緊你"
                  : iAmEnRoute
                    ? "對方喺度等緊你"
                    : `對方已經出發咗 ${enRouteMins} 分鐘`}
              </div>
              <div>而家取消會記一次「臨時取消」。第一次只係提醒，30 日內再有會暫停配對。</div>
              <div>真係有急事，可以先喺對話同對方講聲，俾個面對方。</div>
              {(user.lateCancels30d ?? 0) >= 1 ? (
                <div className="font-bold">
                  你 30 日內已經有 {user.lateCancels30d} 次臨時取消，今次取消會暫停配對{" "}
                  {pauseDays((user.lateCancels30d ?? 0) + 1)} 日。
                </div>
              ) : null}
            </div>
          ) : m.enRouteUser && !m.arrived[m.enRouteUser] ? (
            <p className="text-sm text-muted-foreground">
              配對咗未夠 {CANCEL_GRACE_MIN} 分鐘，而家取消唔會被罰。過咗 {CANCEL_GRACE_MIN} 分鐘，
              {iAmEnRoute ? "你" : "對方"}喺路上時取消就會記一次臨時取消。
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {allArrived
                ? "兩位都到咗，今次交收唔成功（例如換唔到）可以取消，唔會被罰。"
                : now < m.meetAt
                  ? "仲未到約定時間，而家取消唔會被罰。"
                  : "對方未到，而家取消唔會被罰。"}
            </p>
          )}
          {[...(allArrived && m.scenario === "parking" ? ["職員話張單換唔到"] : []), "唔好意思，有急事要走", "唔好意思，唔需要喇", "唔好意思，等唔到要走"].map((t) => (
            <button
              key={t}
              onClick={() => {
                const late = lateIfCancel;
                setCancelOpen(false);
                void aah.cancelMatch(m.id, t).then(
                  () =>
                    late
                      ? toast("已取消，記咗一次臨時取消", { description: "第一次只係提醒；30 日內再有會暫停配對" })
                      : toast("已取消配對"),
                  (e) => toast.error(aahErrorText(e)),
                );
              }}
              className={
                lateIfCancel
                  ? "w-full h-12 rounded-2xl border border-red-300 text-red-700 font-semibold"
                  : "w-full h-12 rounded-2xl border border-border font-semibold"
              }
            >
              {t}
            </button>
          ))}
        </div>
      </BottomSheet>

      <ReportBlockSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targets={others.map((o) => ({ userId: o.userId, name: o.name }))}
        matchId={m.id}
      />
    </AppLayout>
  );
}

function ChangeMeetSheet({
  open,
  onClose,
  match,
}: {
  open: boolean;
  onClose: () => void;
  match: Match;
}) {
  const s = SCENARIOS[match.scenario];
  const places = useMemo(() => {
    const base =
      match.scenario === "parking"
        ? s.meetPlaces
        : [
            `${match.shop}門口`,
            ...s.meetPlaces.filter((p) => !p.includes("門口") || p === "商場正門"),
          ];
    return Array.from(new Set(base));
  }, [match, s]);
  const [place, setPlace] = useState(match.meetPlace);
  const [mins, setMins] = useState(5);
  return (
    <BottomSheet open={open} onClose={onClose} title="改地點／時間">
      <div className="space-y-4 pb-2">
        <div className="space-y-2">
          <div className="text-sm font-bold">喺邊度見？</div>
          <div className="flex flex-wrap gap-2">
            {places.map((p) => (
              <Chip key={p} active={place === p} onClick={() => setPlace(p)}>
                {p}
              </Chip>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <div className="text-sm font-bold">幾時見？</div>
          <div className="flex flex-wrap gap-2">
            {[5, 10, 15, 20].map((n) => (
              <Chip key={n} active={mins === n} onClick={() => setMins(n)}>
                {n} 分鐘後
              </Chip>
            ))}
          </div>
        </div>
        <button
          onClick={() => {
            aah
              .changeMeet(match.id, place, Date.now() + mins * MIN)
              .catch((e) => toast.error(aahErrorText(e)));
            onClose();
          }}
          className="w-full h-12 rounded-2xl bg-[#1a1a1a] text-white font-bold"
        >
          改好，通知對方
        </button>
        <p className="text-xs text-muted-foreground">改咗之後，對方要再確認一次。</p>
      </div>
    </BottomSheet>
  );
}

/** 交收進度：① 已配對 ② 約好見面 ③ 兩個都到 ④ 完成；下面一句講而家要做咩 */
function MatchSteps({
  step,
  parking,
  iConfirmed,
  iArrived,
  pastMeet,
  groupLeft = 0,
}: {
  step: number;
  parking: boolean;
  iConfirmed: boolean;
  iArrived: boolean;
  pastMeet: boolean;
  groupLeft?: number;
}) {
  const labels = ["已配對", "約好見面", "雙方報到", "完成"];
  // 下一步跟真實狀態講，唔好叫人撳一粒已經冇咗嘅掣
  const next = [
    // 過咗時間又未全部確認：一定要重新約（就算自己已經確認咗）
    pastMeet
      ? "原定時間過咗，揀個新時間"
      : iConfirmed
        ? "你已經確認，等對方覆就得"
        : "睇清楚喺邊度、幾點見，啱就撳「OK，就喺度見」；全部人都撳咗先算約好",
    iArrived ? "已經話咗對方知你到咗，等佢到" : "去見面地點，到咗撳「我到咗」",
    parking ? "一齊去換泊車，換到先俾錢；搞掂撳「交收完成」" : "見面交收，搞掂撳「交收完成」",
    "交收完成，多謝晒！",
  ][step - 1];
  return (
    <div className="bg-card rounded-2xl px-4 py-3 space-y-2" data-testid="match-steps">
      <div className="flex items-center gap-1">
        {labels.map((l, i) => (
          <div key={l} className="flex-1 flex flex-col items-center gap-1">
            <div
              className={cn(
                "h-1.5 w-full rounded-full",
                i < step ? "bg-[#2E9E6A]" : "bg-muted",
              )}
            />
            <span className={cn("text-xs", i + 1 === step ? "font-black" : "text-muted-foreground")}>
              {l}
            </span>
          </div>
        ))}
      </div>
      <div className="text-sm font-bold">{groupLeft > 0 ? `未齊人：仲欠 ${groupLeft} 人，齊人先約見面` : step < 4 ? `下一步：${next}` : next}</div>
    </div>
  );
}
