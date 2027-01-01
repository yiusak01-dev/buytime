import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Flag, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { shortMall } from "@/components/aah/Tix";
import { DangerHint } from "@/components/aah/DangerHint";
import { dangerHint } from "@/lib/aah/rules";
import { keepReal, realSaving } from "@/lib/aah/entry";
import { GroupCard } from "@/components/aah/GroupCard";
import { HowFirst, PathBar } from "@/components/aah/HowStory";
import { Money } from "@/components/aah/GroupForm";
import { splitOf, usd } from "@/lib/aah/split";
import { AppLayout } from "@/components/AppLayout";
import { PushPrompt } from "@/components/aah/PushPrompt";
import { BottomSheet, Chip } from "@/components/aah/ui";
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
import { buzz } from "@/lib/aah/buzz";
import { useCurrentMall, useNow, fmtClock, fmtLeft } from "@/lib/aah/geo";
import { LATE_GRACE_MIN, CANCEL_GRACE_MIN, cancelIsLate } from "@/lib/aah/enroute";
import { pauseDays } from "@/lib/aah/penalty";
import { SCENARIOS, payLabel, authorRole } from "@/lib/aah/scenarios";
import { ReportBlockSheet } from "@/components/aah/ReportBlockSheet";
import { rowTitle } from "@/components/aah/FeedRow";
import { ScenarioTips } from "@/components/aah/ScenarioTips";
import { ParkingHandover } from "@/components/aah/ParkingHandover";
import { CONTACT_RE, CONTACT_WARNING } from "@/lib/aah/rules";
import { logEvent } from "@/lib/aah/track";
import type { Match } from "@/lib/aah/types";
import { BottomBar } from "@/components/aah/BottomBar";
import { ChatRow, ChatSheet } from "@/components/aah/ChatSheet";
import { AnimatedMark } from "@/components/aah/BrandMark";
import { Face, Fold, MeetMap, PinArt, Seal, Stamp, stampTier } from "@/components/aah/Tix";
import { savedOf, stampName, useStamps } from "@/lib/aah/stamps";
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
  const [changeOpen, setChangeOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [releaseAsk, setReleaseAsk] = useState(false);
  const [confirmDone, setConfirmDone] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [newPrice, setNewPrice] = useState("");
  const doneShownAt = useRef(0);
  const lastSent = useRef<{ text: string; at: number } | null>(null);

  const everyoneHere =
    !!m && m.participants.length > 0 && m.participants.every((p) => m.arrived[p.userId]);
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
    if (
      !m ||
      m.status !== "active" ||
      !lastOther ||
      lastOther.at <= myRead ||
      !visible ||
      !chatOpen
    )
      return;
    if (markedRef.current === lastOther.id) return;
    markedRef.current = lastOther.id;
    aah.markRead("match", m.id);
  }, [m?.id, m?.status, lastOther?.id, lastOther?.at, myRead, visible, chatOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // 對方（全部人）睇過呢個時間之前嘅訊息未
  const readByAll = (at: number) =>
    !!m?.readAt &&
    m.participants
      .filter((p) => p.userId !== user.id)
      .every((p) => (m.readAt?.[p.userId] ?? 0) >= at);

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
            className="inline-block h-11 px-5 leading-[44px] rounded-2xl bg-[#094E3C] text-white font-bold"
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
  const groupLeft = groupPost?.needCount
    ? Math.max(0, groupPost.needCount + 1 - m.participants.length)
    : 0;
  const iArrived = !!m.arrived[user.id];
  const pastMeet = now > m.meetAt;
  const chatClosed = !active && now - (m.endedAt ?? now) > CHAT_CLOSE_AFTER_MIN * MIN;
  const missing = others.filter((o) => !m.arrived[o.userId]);
  // 全部人到齊：對話照開，交收完成先撳「交收完成」（冇人撳就自動完成）
  const allArrived = m.participants.every((p) => !!m.arrived[p.userId]);
  const lastArrival = Math.max(0, ...m.participants.map((p) => m.arrived[p.userId] ?? 0));
  const inMall = current.mall?.id === m.mallId;
  // 夾單分錢：放單人自己嗰份喺張單度，加入者嗰份喺佢個申請度
  const amAuthor = m.authorId === user.id;
  const joinerPrice = groupPost?.interests.find((i) => i.status === "accepted" && (amAuthor || i.userId === user.id))?.offer;
  const split = groupPost ? splitOf(groupPost, joinerPrice, amAuthor) : null;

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
      toast.error(`GPS 未確認你喺 ${m!.mallName}`, { description: "去到再撳" });
      return;
    }
    const g = geoStore.get();
    try {
      await aah.arrive(m!.id, {
        coords: g.lat != null && g.lng != null ? { lat: g.lat, lng: g.lng } : undefined,
      });
      buzz();
    } catch (e) {
      toast.error(aahErrorText(e));
    }
  }

  const presets = m.enRouteUser
    ? m.enRouteUser === user.id
      ? ["出發咗", "塞車，遲 5 分鐘", "就到", "唔好意思，有急事", `喺${m.meetPlace}等`]
      : [`喺${m.meetPlace}等`, "唔使急，慢慢嚟", "到咗未？", "唔好意思，有急事"]
    : groupLeft > 0
      ? ["買咩款？", "等多陣先", "幾點方便？", "唔好意思，有急事"]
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

  const nameOf = (id: string) => m.participants.find((p) => p.userId === id)?.name ?? "對方";
  const otherNames = others.map((o) => o.name).join("、");
  const unread = !!lastOther && lastOther.at > myRead;
  const free = !m.price;
  const dir = matchPost?.direction ?? "have";
  // 我係攞嘢（俾錢）嗰個，定係放嘢（收錢）嗰個
  const iTake =
    m.scenario !== "groupbuy" && (dir === "want" ? m.authorId === user.id : m.authorId !== user.id);
  const mallInfo = malls.find((x) => x.id === m.mallId);
  const live = active && groupLeft === 0;
  const meeting = live && allConfirmed;
  const planning = live && !allConfirmed;
  // 張單／飛／券用唔到：取消之後唔會自動放返出去，唔會累第二個
  const voidReason =
    m.scenario === "parking"
      ? "張單換唔到"
      : m.scenario === "dining"
        ? "張飛用唔到（過咗號／唔俾轉）"
        : m.scenario === "offer"
          ? "張券用唔到"
          : null;
  const gotWord = m.scenario === "parking" ? "換到" : "攞到";
  const report = (
    <ReportBlockSheet
      open={reportOpen}
      onClose={() => setReportOpen(false)}
      targets={others.map((o) => ({ userId: o.userId, name: o.name }))}
      matchId={m.id}
    />
  );
  const circle = "w-[46px] h-[46px] grid place-items-center rounded-full bg-white";
  const topBtns = (
    <div className="flex justify-between px-3.5 pt-[max(0.9rem,env(safe-area-inset-top))]">
      <button onClick={() => navigate({ to: "/me" })} aria-label="返回" className={circle}>
        <ArrowLeft className="w-6 h-6" strokeWidth={2.8} />
      </button>
      {others.length > 0 && (
        <button onClick={() => setReportOpen(true)} aria-label="舉報或封鎖" className={`${circle} !w-auto px-4 !flex items-center gap-1.5 text-[15px] font-bold`}>
          <Flag className="w-5 h-5" /> 舉報
        </button>
      )}
    </div>
  );

  if (m.status === "completed")
    return (
      <DoneView
        match={m}
        saved={savedOf(
          {
            scenario: m.scenario,
            mine: m.authorId === user.id,
            direction: dir,
            fields: matchPost?.fields ?? {},
            price: m.price,
            at: m.endedAt ?? now,
          },
          mallInfo,
        )}
        iTake={iTake}
        split={split}
        otherNames={otherNames}
        top={topBtns}
        report={report}
      />
    );

  return (
    <AppLayout hideNav>
      {meeting ? (
        <>
          <MeetMap
            meArrived={iArrived}
            others={others.map((o) => ({ ...o, arrived: !!m.arrived[o.userId] }))}
          >
            <div className="relative">{topBtns}</div>
          </MeetMap>
          <div className="px-5 pt-4 text-center" data-testid="match-steps">
            {groupPost ? <PathBar step={allArrived ? 3 : 2} /> : <Dots step={allArrived ? 3 : iArrived ? 2 : 1} />}
            <h1 className="text-[28px] font-black leading-tight mt-3">
              {allArrived
                ? m.scenario === "parking"
                  ? "一齊去換泊車"
                  : m.scenario === "groupbuy"
                    ? "一齊去埋單"
                    : "而家交收"
                : iArrived
                  ? "你到咗"
                  : m.meetPlace}
            </h1>
            <div className="text-[17px] font-bold">{shortMall(m.mallName)}</div>
            <div className="text-[19px] font-bold text-[#14704F] mt-1">
              {allArrived
                ? m.scenario === "groupbuy"
                  ? split?.me != null
                    ? `你俾 ${usd(split.me)}・${otherNames} ${usd(split.them!)}`
                    : "各自俾自己嗰份"
                  : free
                    ? "免費，唔使俾錢"
                    : `${gotWord}先${iTake ? "俾" : "收"} $${m.price}`
                : iArrived
                  ? `等緊 ${missing.map((o) => o.name).join("、")}`
                  : pastMeet && now <= m.meetAt + NO_SHOW_GRACE_MIN * MIN
                    ? "而家見"
                    : `${fmtClock(m.meetAt)} 見${pastMeet ? "（過咗時間）" : ""}${split?.me != null ? `・你俾 ${usd(split.me)}` : !groupPost && m.price ? `・${gotWord}先${iTake ? "俾" : "收"} $${m.price}` : ""}`}
            </div>
            {!iArrived && !allArrived && !pastMeet && (
              <div className="text-[17px] font-black mt-1" data-testid="agreed">
                約好咗！{m.meetAt - now > 10 * MIN ? `${fmtClock(m.meetAt - 5 * MIN)} 左右行過去` : "而家可以行過去"}
              </div>
            )}
            {iArrived &&
              !allArrived &&
              !showEnRoute &&
              now <= m.meetAt + NO_SHOW_GRACE_MIN * MIN && (
                <div className="text-[15px] text-muted-foreground mt-1">
                  過咗 {fmtClock(m.meetAt + NO_SHOW_GRACE_MIN * MIN)} 佢未到，可以報失約
                </div>
              )}
          </div>
        </>
      ) : planning ? (
        <>
          <div className="bg-[#FEE64E] rounded-b-[34px] pb-6 text-center">
            {topBtns}
            {groupPost && (
              <div className="px-5 pb-6 pt-4">
                <PathBar step={1} />
              </div>
            )}
            <div className="flex justify-center -mt-4">
              <Face name="你" me size={84} className="border-[5px] border-white" />
              {others.slice(0, 3).map((o) => (
                <Face
                  key={o.userId}
                  name={o.name}
                  size={84}
                  className="border-[5px] border-white -ml-4"
                />
              ))}
            </div>
            <h1 className="text-[30px] font-black mt-3 px-5 leading-tight">
              {pastMeet
                ? "未約好，再揀時間"
                : iConfirmed
                  ? `等 ${otherNames} 確認`
                  : m.authorId === user.id
                    ? `約 ${otherNames} 見面`
                    : `${m.participants.find((p) => p.userId === m.authorId)?.name ?? "佢"} 揀咗你！`}
            </h1>
            <div className="text-[18px] font-bold mt-1">
              {pastMeet ? "唔會罰，揀過個時間就得" : iConfirmed ? "未約好，唔好出發住" : "啱嘅話就確認"}
            </div>
          </div>
          <div className="px-4 pt-4 space-y-3" data-testid="match-steps">
            {groupPost && <GroupCard post={groupPost} joiner={joinerPrice} amAuthor={amAuthor} other={others.length === 1 ? otherNames : undefined} at={m.meetAt} meId={user.id} />}
            <div className={cn("bg-card rounded-[24px] px-5 py-4 flex items-center gap-4", groupPost && "hidden")}>
              <PinArt size={46} />
              <div>
                <div className="text-[16px] font-bold">{shortMall(m.mallName)}</div>
                <div className="text-[22px] font-black leading-tight">{m.meetPlace}</div>
              </div>
            </div>
            <div className={cn("grid grid-cols-2 gap-3", groupPost && "hidden")}>
              <div className="bg-card rounded-[24px] px-5 py-4">
                <div className="text-[15px] text-muted-foreground">幾點</div>
                <div
                  className={cn(
                    "text-[34px] font-black leading-tight",
                    pastMeet && "line-through text-muted-foreground",
                  )}
                >
                  {fmtClock(m.meetAt)}
                </div>
              </div>
              <div className="bg-card rounded-[24px] px-5 py-4">
                <div className="text-[15px] text-muted-foreground">
                  {m.scenario === "groupbuy"
                    ? "點俾"
                    : free
                      ? "幾錢"
                      : `${gotWord}先${iTake ? "俾" : "收"}`}
                </div>
                <div className="text-[34px] font-black leading-tight">
                  {m.scenario === "groupbuy" ? "各自俾" : free ? "免費" : `$${m.price}`}
                </div>
              </div>
            </div>
            {pastMeet && (
              // 約好嘅時間已經過咗：唔俾確認舊時間（費事一確認就即刻被報冇出現），揀個新時間
              <div className="space-y-2" data-testid="meet-expired">
                <div className="text-[17px] font-black px-1">幾時見？</div>
                <div className="flex gap-2">
                  {[5, 10, 15].map((mins) => (
                    <button
                      key={mins}
                      onClick={() =>
                        aah
                          .changeMeet(m.id, m.meetPlace, Date.now() + mins * MIN)
                          .catch((e) => toast.error(aahErrorText(e)))
                      }
                      className="flex-1 h-16 rounded-[22px] bg-[#FDB801] text-[#10352A] text-[20px] font-black leading-tight"
                    >
                      {fmtClock(now + mins * MIN)}
                      <span className="block text-[14px] font-bold">{mins} 分鐘後</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="bg-[#094E3C] text-white rounded-b-[34px] pb-6 text-center">
          <div className="text-[#10352A]">{topBtns}</div>
          <h1 className="text-[28px] font-black px-5 -mt-2">
            {active
              ? `仲爭 ${groupLeft} 個人`
              : m.status === "cancelled"
                ? cancelledByOther
                  ? "對方取消咗"
                  : "取消咗"
                : "今次冇成事"}
          </h1>
          <div className="text-[17px] text-[#CFE3DA] mt-1 px-5">
            {active ? (matchPost && matchPost.leaveAt <= now ? "搵人時間過咗。未約好，唔好出發住" : "齊人先約見面，唔好出發住") : matchTitle}
          </div>
        </div>
      )}

      <div className="px-4 pt-4 pb-4 space-y-3">
        {active && lastOther && dangerHint(lastOther.text, m.scenario) && (
          <div className="bg-card rounded-[22px] p-3.5" data-testid="danger-msg">
            <div className="text-[16px]">
              {nameOf(lastOther.from)}：{lastOther.text}
            </div>
            <DangerHint text={lastOther.text} scenario={m.scenario} onReport={() => setReportOpen(true)} />
          </div>
        )}
        {active && !live && groupPost && (
          <div className="bg-card rounded-[24px] p-4 space-y-3" data-testid="partial">
            <div className="text-[18px] font-black">而家有：你、{otherNames}</div>
            {amAuthor ? (
              <Link to="/post/$postId" params={{ postId: groupPost.id }} className="h-14 rounded-full bg-[#FDB801] text-[17px] font-black grid place-items-center">
                {groupPost.leaveAt > now
                  ? groupPost.interests.some((i) => i.status === "pending")
                    ? `有 ${groupPost.interests.filter((i) => i.status === "pending").length} 個人想夾，去揀`
                    : `仲搵緊人，${fmtClock(groupPost.leaveAt)} 截止・加時`
                  : "再搵人"}
              </Link>
            ) : (
              <div className="text-[16px]">{groupPost.leaveAt > now ? `仲搵緊人，${fmtClock(groupPost.leaveAt)} 截止` : "搵人時間過咗，傾吓或者退出"}</div>
            )}
          </div>
        )}
        {active && !live && (
          <button
            onClick={() => setCancelOpen(true)}
            className="w-full h-11 text-[16px] font-bold underline underline-offset-4 text-muted-foreground"
          >
            {lateIfCancel ? "退出" : "退出（唔會罰）"}
          </button>
        )}
        {live && (
          <div className="flex flex-wrap justify-center gap-x-6 text-[16px] font-bold">
            {groupPost && !allArrived && groupPost.fields.split === "half" && (
              <button onClick={() => setPriceOpen(true)} className="h-11 underline underline-offset-4">
                改我件貨價錢
              </button>
            )}
            {!allArrived && (
              <button
                onClick={() => setChangeOpen(true)}
                className="h-11 underline underline-offset-4"
              >
                改時間地點
              </button>
            )}
            <button
              onClick={() => setCancelOpen(true)}
              className="h-11 underline underline-offset-4 text-muted-foreground"
            >
              {allArrived
                ? m.scenario === "parking"
                  ? "換唔到，取消（唔會罰）"
                  : m.scenario === "groupbuy"
                    ? "買唔成，取消（唔會罰）"
                    : "取消今次（唔會罰）"
                : lateIfCancel
                  ? "取消"
                  : "取消（唔會罰）"}
            </button>
          </div>
        )}
        {m.status === "cancelled" && (
          <div className="space-y-3 text-center">
            {cancelledByOther && m.lateCancel && iArrived && (
              <div className="text-sm text-muted-foreground">你到咗佢先取消，已經記低佢一次。</div>
            )}
            {m.cancelledBy === user.id && m.lateCancel && (
              <div className="text-sm text-amber-800">佢到咗你先取消，記咗一次。</div>
            )}
            <div className="text-[17px] font-bold">{m.price && !iTake ? "今次冇收到錢" : "唔使俾錢"}{m.cancelledBy === user.id && m.lateCancel ? "" : "，你冇扣分"}</div>
            {m.authorId === user.id && matchPost?.status === "open" && matchPost.leaveAt > now && (
              <div className="bg-card rounded-[24px] p-4 space-y-3 text-left" data-testid="relisted">
                <div className="text-[17px] font-black">
                  {m.scenario === "dining" ? "張飛" : m.scenario === "offer" ? "張券" : m.scenario === "groupbuy" ? "個夾單" : "張單"}放返咗出去，{fmtClock(matchPost.leaveAt)} 落架
                </div>
                <div className="flex gap-2">
                  <Link
                    to="/post/$postId"
                    params={{ postId: matchPost.id }}
                    className="flex-1 h-14 rounded-full bg-[#FDB801] text-[17px] font-black grid place-items-center"
                  >
                    繼續搵人
                  </Link>
                  <button
                    onClick={() =>
                      void aah.cancelPost(matchPost.id).then(
                        () => toast("收返咗"),
                        (e) => toast.error(aahErrorText(e)),
                      )
                    }
                    className="flex-1 h-14 rounded-full bg-[#EFF5F1] text-[17px] font-black"
                  >
                    唔放喇
                  </button>
                </div>
              </div>
            )}
            {(cancelledByOther || m.authorId !== user.id) && (
              <Link
                to="/"
                search={{ cat: m.scenario }}
                className="flex items-center justify-between rounded-full bg-[#FDB801] px-6 h-14 text-[17px] font-black"
              >
                <span>
                  {alternatives.length > 0
                    ? `呢度仲有 ${alternatives.length} 個${SCENARIOS[m.scenario].label}`
                    : "睇吓仲有咩"}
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
            <div className="bg-[#E3F5EC] text-[#0B5C43] rounded-2xl p-4 space-y-1">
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
            <div className="space-y-3">
              <div className="bg-card rounded-[24px] p-4 text-[17px] font-bold text-center">
                記低咗對方冇出現。你唔使俾錢，冇扣分
              </div>
              <Link
                to={m.authorId === user.id ? "/give" : "/"}
                className="h-[60px] rounded-full bg-[#FDB801] text-[19px] font-black grid place-items-center"
              >
                {m.authorId === user.id ? "再放過" : "搵另一個"}
              </Link>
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
                {planning ? "雙方確認咗先算約好，未確認取消唔會罰。" : `${fmtClock(graceEnd)} 都未到，佢可以取消，記你一次遲到。`}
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
                        className="flex-1 h-11 rounded-2xl bg-[#094E3C] text-white font-bold"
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
                    className="w-full h-11 rounded-2xl bg-[#094E3C] text-white font-bold"
                  >
                    對方遲到・取消並重新放出
                  </button>
                ))}
            </div>
          ))}

        {/* 過咗約定時間：對方到咗未？ */}
        {active && now > m.meetAt + NO_SHOW_GRACE_MIN * MIN && iArrived && missing.length > 0 && (
          <div className="bg-[#FFF6CC] border border-[#FDB801] rounded-2xl p-4 space-y-3">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              對方到咗未？
            </div>
            {missing.map((o) => (
              <div key={o.userId} className="flex items-center gap-2">
                <div className="flex-1 text-sm font-semibold">{o.name}</div>
                <button
                  onClick={() => act(aah.arrive(m.id, { userId: o.userId }))}
                  className="h-9 px-3 rounded-full bg-[#094E3C] text-white text-sm font-bold"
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
        {active &&
          allConfirmed &&
          groupLeft === 0 &&
          pastMeet &&
          !iArrived &&
          now - m.meetAt > 10 * MIN && (
            <div className="text-xs bg-amber-50 text-amber-900 rounded-xl px-3 py-2">
              見咗面？記得撳「我到咗」
            </div>
          )}

        {active && <PushPrompt reason="佢傳訊息、到咗，都會通知你。" />}

        {active && (
          <Fold title="點樣交收？" testid="handover-howto">
            <button onClick={() => setHowOpen(true)} className="h-12 w-full rounded-full bg-[#FEE64E] text-[17px] font-black">
              睇圖：三步搞掂
            </button>
            {m.scenario === "parking" ? (
              <ParkingHandover mall={mallInfo} />
            ) : (
              <div className="text-[16px]">{s.handoverHint}。</div>
            )}
            {m.price != null && m.price > 0 && (
              <ul className="text-[15px] space-y-1.5" data-testid="pay-tips">
                <li className="font-black text-[#B3261E]">{gotWord}先俾錢，唔好預先轉數</li>
                {m.payMethods.some((p) => p !== "cash") && (
                  <li>
                    {payLabel(m.payMethods.filter((p) => p !== "cash"))}：掃對方收款碼，唔使交換電話
                  </li>
                )}
                <li>收錢：開自己個收款 app 睇，唔好信截圖</li>
                <li>
                  講好 ${m.price} 就 ${m.price}；佢加價就撳右上角旗仔舉報
                </li>
              </ul>
            )}
            <ScenarioTips
              scenario={m.scenario}
              role={
                m.scenario === "groupbuy"
                  ? m.authorId === user.id
                    ? "giver"
                    : "taker"
                  : m.authorId === user.id
                    ? authorRole(dir)
                    : authorRole(dir) === "giver"
                      ? "taker"
                      : "giver"
              }
              mall={mallInfo}
            />
          </Fold>
        )}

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

      <BottomBar>
        {chatClosed ? (
          <div className="text-center text-[16px] py-3 text-muted-foreground">對話已關閉</div>
        ) : (
          <>
            {(active || m.messages.some((x) => x.from !== "system")) && (
              <ChatRow
                messages={m.messages}
                meId={user.id}
                nameOf={nameOf}
                unread={unread}
                onOpen={() => setChatOpen(true)}
              />
            )}
            {planning && !iConfirmed && !pastMeet && (
              <>
                <button
                  onClick={() => void act(aah.confirmMeet(m.id))}
                  disabled={!!split && split.short > 0}
                  className={primary}
                  data-testid="confirm-meet"
                >
                  {split && split.short > 0 ? `仲差 $${split.short}，未減到` : <>確認 {fmtClock(m.meetAt)} 見{split?.me != null ? `・俾 ${usd(split.me)}` : ""}</>}
                </button>
                <div className="text-center text-[15px] text-muted-foreground">
                  {others.length > 1 ? "全部人" : "雙方"}確認先算約好；約好唔嚟，重犯會暫停，
                  <button
                    onClick={() => setRulesOpen(true)}
                    className="underline underline-offset-2 font-bold h-8"
                  >
                    規則
                  </button>
                </div>
              </>
            )}
            {planning && iConfirmed && !pastMeet && (
              <>
                <div className="w-full min-h-[58px] rounded-full border-[3px] border-dashed border-[#B9CDC2] text-[17px] font-bold grid place-items-center px-4 text-center">
                  {iArrived ? `你到咗，等緊 ${otherNames}` : `等緊 ${otherNames}，唔使做嘢`}
                </div>
                <div className="text-center text-[15px]">{fmtClock(m.meetAt)} 都未確認，就當未約成，唔會罰</div>
                {!iArrived && (
                  <button onClick={arrive} className="w-full h-10 text-[16px] font-bold underline underline-offset-4">
                    我已經到咗
                  </button>
                )}
              </>
            )}
            {meeting &&
              (allArrived ? (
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
                  className={confirmDone ? `${primary} !bg-[#094E3C] !text-white` : primary}
                  data-testid="handover-done"
                >
                  {confirmDone
                    ? "真係搞掂？再撳一下"
                    : m.scenario === "groupbuy"
                      ? "買完喇"
                      : free
                        ? iTake || m.scenario === "parking"
                          ? `${gotWord}喇`
                          : m.scenario === "dining"
                            ? "交咗張飛"
                            : "交咗張券"
                        : `${iTake || m.scenario === "parking" ? gotWord : "交咗"}，${iTake ? "俾" : "收"}咗錢`}
                </button>
              ) : iArrived ? (
                <div className={waiting}>等 {missing.map((o) => o.name).join("、")} 到</div>
              ) : (
                <button onClick={arrive} className={primary}>
                  我到咗
                </button>
              ))}
            {active && groupLeft > 0 && (
              <button
                onClick={() => setCancelOpen(true)}
                className="w-full h-11 text-[16px] text-muted-foreground"
              >
                唔夾喇
              </button>
            )}
            {allArrived && active && (
              <div className="text-center text-[14px] text-muted-foreground">
                {fmtClock(lastArrival + HANDOVER_AUTO_MIN * MIN)} 自動完成；交收唔到，之前撳「取消」
              </div>
            )}
          </>
        )}
      </BottomBar>

      <ChatSheet
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        title={otherNames}
        messages={m.messages.filter(
          // 夾單未齊人：「配對成功！確認見面…」嗰句未啱用，齊人先顯示
          (msg) => !(groupLeft > 0 && msg.from === "system" && msg.text.startsWith("配對成功")),
        )}
        meId={user.id}
        nameOf={nameOf}
        group={m.participants.length > 2}
        isRead={readByAll}
        presets={active ? presets : []}
        onSend={active ? guardedSend : undefined}
        scenario={m.scenario}
        onReport={() => {
          setChatOpen(false);
          setReportOpen(true);
        }}
        note={
          active
            ? undefined
            : `${fmtClock((m.endedAt ?? now) + CHAT_CLOSE_AFTER_MIN * MIN)} 關閉對話`
        }
      />

      <BottomSheet open={rulesOpen} onClose={() => setRulesOpen(false)} title="失約會點？">
        <div className="space-y-4 pb-2">
          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              ["第 1 次", "提醒"],
              ["第 2 次", "停 1 日"],
              ["第 3 次", "停 7 日"],
              ["再有", "停 30 日"],
            ].map(([a, b], i) => (
              <div
                key={a}
                className="rounded-2xl py-3"
                style={{ background: ["#CFE6DA", "#FFF2A8", "#FFD873", "#F6B7A5"][i] }}
              >
                <div className="text-[14px]">{a}</div>
                <div className="text-[16px] font-black">{b}</div>
              </div>
            ))}
          </div>
          <ul className="text-[16px] space-y-2">
            <li>30 日內計；第 2 次起會扣分。</li>
            {m.enRouteUser ? (
              <>
                <li>配對 {CANCEL_GRACE_MIN} 分鐘後，去緊嘅人仲喺路上，邊個無故取消都會記一次。</li>
                <li>去緊嘅人遲 {LATE_GRACE_MIN} 分鐘，對方可以取消，記佢一次遲到。</li>
              </>
            ) : (
              <li>有急事？{fmtClock(m.meetAt)} 之前取消，唔會罰。</li>
            )}
            <li>有誤會？48 小時內喺「我的」申訴。</li>
          </ul>
          <button onClick={() => setRulesOpen(false)} className={primary}>
            知道
          </button>
        </div>
      </BottomSheet>

      {howOpen && <HowFirst id={m.scenario} role={m.scenario !== "groupbuy" && iTake ? "take" : "give"} force onClose={() => setHowOpen(false)} />}
      <BottomSheet open={priceOpen} onClose={() => setPriceOpen(false)} title="你件貨而家幾錢？">
        <div className="space-y-3 pb-2">
          <Money label="" value={newPrice} onChange={setNewPrice} ph="例如 500" />
          <div className="text-[16px] font-bold text-center">改咗要 {otherNames} 再確認，先算約好</div>
          <button
            disabled={!Number(newPrice)}
            onClick={() => {
              aah.repriceGroup(m.id, Number(newPrice)).then(
                () => toast.success(`改咗做 $${Number(newPrice)}，等對方確認`),
                (e) => toast.error(aahErrorText(e)),
              );
              setPriceOpen(false);
              setNewPrice("");
            }}
            className="w-full h-[56px] rounded-full bg-[#094E3C] text-white text-[18px] font-black disabled:bg-[#E6EAE4] disabled:text-[#4C6459]"
          >
            改價，問對方得唔得
          </button>
        </div>
      </BottomSheet>

      <ChangeMeetSheet open={changeOpen} onClose={() => setChangeOpen(false)} match={m} />

      <BottomSheet
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={allArrived ? "取消今次交收" : "取消配對"}
      >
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
          {[
            ...(voidReason ? [voidReason] : []),
            ...(iTake && !free ? ["對方臨時加價，唔要喇", "對方要先過數，唔要喇"] : []),
            "唔好意思，有急事要走",
            "唔好意思，唔需要喇",
            "唔好意思，等唔到要走",
          ].map((t) => (
            <button
              key={t}
              onClick={() => {
                const late = lateIfCancel;
                setCancelOpen(false);
                void aah.cancelMatch(m.id, t, { void: t === voidReason }).then(
                  () =>
                    late
                      ? toast("已取消，記咗一次臨時取消", {
                          description: "第一次只係提醒；30 日內再有會暫停配對",
                        })
                      : undefined,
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

      {report}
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
  const now = useNow(15000);
  const [at, setAt] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  // 逢 5 分鐘一格，掣直接寫鐘數
  const first = Math.ceil((now + 3 * MIN) / (5 * MIN)) * 5 * MIN;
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
            {[0, 5, 10, 15, 25].map((n) => {
              const t = first + n * MIN;
              return (
                <Chip
                  key={n}
                  active={at === t}
                  onClick={() => {
                    setAt(t);
                    setCustom("");
                  }}
                >
                  {fmtClock(t)}
                </Chip>
              );
            })}
          </div>
          <label className="flex items-center gap-3 text-[16px] font-bold">
            自己揀
            <input
              type="time"
              aria-label="自己揀見面時間"
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value);
                const hm = e.target.value.match(/^(\d{1,2}):(\d{2})$/);
                if (!hm) return;
                const hk = new Date(now + 8 * 3600_000);
                const t = Date.UTC(hk.getUTCFullYear(), hk.getUTCMonth(), hk.getUTCDate(), Number(hm[1]), Number(hm[2])) - 8 * 3600_000;
                setAt(t > now + MIN ? t : null);
              }}
              className="flex-1 h-12 rounded-[16px] bg-[#EFF5F1] px-4 text-[18px] outline-none"
            />
          </label>
        </div>
        <button
          disabled={(!at || Math.abs(at - match.meetAt) < MIN) && place === match.meetPlace}
          onClick={() => {
            aah
              .changeMeet(match.id, place, at ?? Math.max(match.meetAt, Date.now() + 3 * MIN))
              .catch((e) => toast.error(aahErrorText(e)));
            onClose();
          }}
          className="w-full h-[56px] rounded-full bg-[#094E3C] text-white text-[18px] font-black disabled:bg-[#E6EAE4] disabled:text-[#4C6459]"
        >
          {custom && !at ? "要遲過而家先得" : at && Math.abs(at - match.meetAt) >= MIN ? `改做 ${fmtClock(at)} 見，問對方得唔得` : "改好，問對方得唔得"}
        </button>
        <div className="text-[15px] text-center">{match.participants.every((p) => match.confirmedBy.includes(p.userId)) ? `原本 ${fmtClock(match.meetAt)} 會即刻取消，` : ""}對方確認先算約好</div>
      </div>
    </BottomSheet>
  );
}

const primary =
  "w-full h-[60px] rounded-full bg-[#FDB801] text-[#10352A] text-[21px] font-black active:scale-[0.98] transition-transform";
const waiting =
  "w-full h-[60px] rounded-full bg-[#E6EAE4] text-[#4C6459] text-[18px] font-black grid place-items-center";

/** 三格進度：去地點 → 等齊人 → 交收 */
function Dots({ step }: { step: number }) {
  return (
    <div className="flex justify-center gap-2" role="img" aria-label={`第 ${step} 步，共 3 步`}>
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className="w-16 h-2 rounded-full"
          style={{ background: i <= step ? "#14704F" : "#D5DDD5" }}
        />
      ))}
    </div>
  );
}

/** 搞掂：兩邊砌返做 logo，蓋個商場印花 */
function DoneView({
  match: m,
  saved,
  iTake,
  split,
  otherNames,
  top,
  report,
}: {
  match: Match;
  saved: number;
  iTake: boolean;
  split?: ReturnType<typeof splitOf> | null;
  otherNames: string;
  top: ReactNode;
  report: ReactNode;
}) {
  const donePost = useAahState().posts.find((p) => p.id === m.postId);
  const { malls } = useAahMalls();
  const real = m.scenario === "parking" && donePost ? realSaving({ fields: donePost.fields, price: m.price }, malls.find((x) => x.id === m.mallId), m.endedAt ?? m.meetAt) : null;
  useEffect(() => {
    if (iTake && real != null) keepReal(m.id, Math.max(0, real));
  }, [iTake, real, m.id]);
  const { stamps, ready, counted, districts } = useStamps(malls);
  const navigate = useNavigate();
  const [revealOff, setRevealOff] = useState(false);
  const [revealOn, setRevealOn] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const { user } = useAahState();
  // 啱啱完成先震一下；睇返舊紀錄唔震
  useEffect(() => {
    if (Date.now() - (m.endedAt ?? 0) < 60000) buzz();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mall = stampName(m.mallName);
  const isCounted = !ready || counted.has(m.id);
  const have = stamps.find((x) => x.key === mall)?.count ?? 0;
  const count = isCounted ? Math.max(1, have) : have;
  const tier = stampTier(count);
  // 呢次啱啱儲齊成區：揭曉隱藏地區印（淨係啱完成嗰陣，睇返舊紀錄唔彈）
  const area = districts.find((x) => x.malls.some((y) => y.key === mall));
  const unlocked =
    ready &&
    isCounted &&
    count === 1 &&
    !!area?.seal &&
    area.full &&
    Date.now() - (m.endedAt ?? 0) < 10 * 60000;
  useEffect(() => {
    if (!unlocked) return;
    const id = setTimeout(() => {
      setRevealOn(true);
      void buzz();
    }, 2200);
    return () => clearTimeout(id);
  }, [unlocked]);
  const line =
    m.scenario === "groupbuy"
      ? split?.each
        ? `你預計俾 ${usd(split.me!)}，慳 ${usd(split.each)}`
        : "夾到喇"
      : iTake
        ? saved > 0
          ? m.scenario === "parking"
            ? real != null
              ? real > 0
                ? `實慳 $${real}`
                : "換到喇"
              : `最多慳到 $${saved}`
            : `慳咗 $${saved}`
          : m.scenario === "dining"
            ? "唔使再排隊"
            : "攞到喇"
        : m.price
          ? `收咗 $${m.price}`
          : "你幫到人喇";
  const chatOk = Date.now() - (m.endedAt ?? Date.now()) < CHAT_CLOSE_AFTER_MIN * MIN;
  return (
    <AppLayout hideNav tint="#FEE64E">
      {top}
      {report}
      <div className="px-5 pb-6 flex flex-col items-center text-center min-h-[calc(100dvh-90px)]">
        <AnimatedMark width="150px" />
        <h1 className="text-[42px] font-black leading-tight mt-4">啱啱好！</h1>
        <div className="text-[22px] font-black text-[#0B5C43]">{line}</div>
        {iTake && m.price != null && m.price > 0 && (
          <div className="text-[17px] font-bold">約定俾對方 ${m.price}</div>
        )}

        <div
          className="w-full bg-card rounded-[26px] px-5 py-4 mt-6 flex items-center gap-5 text-left"
          data-testid="stamp-card"
        >
          <Stamp name={m.mallName} count={count} pop={isCounted} />
          <div className="min-w-0">
            <div className="text-[20px] font-black leading-snug">
              {!isCounted
                ? "今次唔計印花"
                : count === 1
                  ? `儲到 ${mall} 印花`
                  : `${mall} 第 ${count} 次`}
            </div>
            <div className="text-[16px] text-muted-foreground">
              {!isCounted
                ? "一日一個商場、一星期同一個人，各計一次"
                : tier.next
                  ? `再 ${tier.next - count} 次變${tier.next === 5 ? "銀印" : "金印"}`
                  : "金印喇！"}
            </div>
          </div>
        </div>

        <div className="mt-5 min-h-[52px] flex items-center gap-3 text-[17px] font-bold">
          {m.rated ? (
            <span>多謝你話我哋知</span>
          ) : (
            <>
              <span className="truncate max-w-[9rem]">{otherNames} 點呀？</span>
              <button
                onClick={() => void aah.rateMatch(m.id, "up").catch(() => {})}
                className="h-12 px-6 rounded-full bg-white font-black"
              >
                好
              </button>
              <button
                onClick={() => void aah.rateMatch(m.id, "down").catch(() => {})}
                className="h-12 px-5 rounded-full bg-white"
              >
                麻麻
              </button>
            </>
          )}
        </div>

        <div className="flex-1" />
        <Link
          to="/stamps"
          className="w-full h-[60px] rounded-full bg-[#094E3C] text-white text-[20px] font-black grid place-items-center mt-6"
        >
          睇我啲印花
        </Link>
        <div className="flex gap-6 mt-2 text-[16px] font-bold">
          <Link to="/" className="h-11 grid place-items-center">
            再搵着數
          </Link>
          {chatOk && (
            <button onClick={() => setChatOpen(true)} className="h-11">
              睇返對話
            </button>
          )}
        </div>
      </div>
      {unlocked && revealOn && !revealOff && area && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="揭曉隱藏印花"
          data-testid="seal-reveal"
          className="fixed inset-0 z-[70] bg-[#FEE64E] flex flex-col items-center text-center px-6 pt-[max(4.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <div className="text-[20px] font-black">
            {area.name} {area.got}/{area.malls.length} 儲齊！
          </div>
          <div className="mt-7">
            <Seal district={area.name} malls={area.malls.length} pop />
          </div>
          <h2 className="text-[32px] font-black mt-7">揭曉隱藏印花！</h2>
          {districts.some((x) => x.seal && !x.full) && (
            <div className="text-[17px]">
              仲有 {districts.filter((x) => x.seal && !x.full).length} 個等你發現
            </div>
          )}
          <div className="flex-1" />
          <button
            onClick={() => navigate({ to: "/stamps", search: { d: area.name } })}
            className="w-full max-w-lg h-[60px] rounded-full bg-[#094E3C] text-white text-[20px] font-black"
          >
            睇印花簿
          </button>
          <button onClick={() => setRevealOff(true)} className="h-12 text-[16px] font-bold">
            遲啲先
          </button>
        </div>
      )}
      <ChatSheet
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        title={otherNames}
        messages={m.messages}
        meId={user.id}
        nameOf={(id) => m.participants.find((p) => p.userId === id)?.name ?? "對方"}
        isRead={() => false}
        presets={[]}
      />
    </AppLayout>
  );
}
