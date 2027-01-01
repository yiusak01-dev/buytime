import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Pin, Flag } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PushPrompt } from "@/components/aah/PushPrompt";
import { BottomSheet, Chip, DemoBadge } from "@/components/aah/ui";
import { RegisterSheet } from "@/components/aah/RegisterSheet";
import { DangerHint } from "@/components/aah/DangerHint";
import { getEntry, saveEntry } from "@/lib/aah/entry";
import { GroupCard } from "@/components/aah/GroupCard";
import { Money } from "@/components/aah/GroupForm";
import { HowFirst, PathBar, StepPics } from "@/components/aah/HowStory";
import { dealSaving, meetAtOf, splitOf } from "@/lib/aah/split";
import { rowTitle } from "@/components/aah/FeedRow";
import { priceLabel } from "@/components/aah/PostCard";
import { ChatRow, ChatSheet } from "@/components/aah/ChatSheet";
import {
  Face,
  FactRow,
  Fold,
  Radar,
  TicketHero,
  groupLeft,
  shortMall,
} from "@/components/aah/Tix";
import {
  aah,
  aahErrorText,
  getSettings,
  getRules,
  pinIsFree,
  testLocationAllowed,
  useAahLive,
  useAahMode,
  useAahState,
  isBanned,
  pinnedCountInMall,
  nextPinFreeAt,
  MAX_PINNED_PER_MALL,
  PIN_MINUTES,
  PIN_PROMPT_AFTER_MIN,
} from "@/lib/aah/store";
import { useAahMalls, nearbyMalls, demoAudience } from "@/lib/aah/malls";
import { Switch } from "@/components/ui/switch";
import { useDocVisible } from "@/lib/aah/visible";
import { done } from "@/lib/aah/notify";
import { useCurrentMall, useNow, fmtClock, fmtLeft, fmtAgo, useGeo, geoStore } from "@/lib/aah/geo";
import { distanceM } from "@/lib/aah/malls";
import {
  acceptsEnRoute,
  etaChoices,
  fmtKm,
  sortInterests,
  suggestedInterest,
  LATE_GRACE_MIN,
} from "@/lib/aah/enroute";
import type { InterestOpts } from "@/lib/aah/remote";
import { SCENARIOS, payLabel, authorRole, receiptCountNote, stackRule } from "@/lib/aah/scenarios";
import { ScenarioTips } from "@/components/aah/ScenarioTips";
import { ReportBlockSheet } from "@/components/aah/ReportBlockSheet";
import { ParkingHandover } from "@/components/aah/ParkingHandover";
import { postPriceCheck, CONTACT_RE, CONTACT_WARNING } from "@/lib/aah/rules";
import { buyerParkingSaving, quoteParkingReceipt } from "@/lib/aah/pricing";
import type { Post } from "@/lib/aah/types";
import { BottomBar } from "@/components/aah/BottomBar";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/post/$postId")({
  head: () => ({ meta: [{ title: "詳情 · 啱啱好" }] }),
  component: PostPage,
});

const hkDay = (t: number) => Math.floor((t + 8 * 3600_000) / 86400_000);

function PostPage() {
  const { postId } = Route.useParams();
  const { posts, user } = useAahState();
  const post = posts.find((p) => p.id === postId);
  // 開住 post：有人有興趣、對方覆訊息、揀咗你，都即刻見到
  useAahLive("post", postId, !post || post.status === "open");

  useEffect(() => {
    if (post) aah.viewPost(post.id);
  }, [post?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!post) {
    return (
      <AppLayout hideNav>
        <div className="p-8 text-center space-y-3">
          <div className="text-4xl">🤷</div>
          <div className="font-bold">搵唔到呢個 post</div>
          <p className="text-sm text-muted-foreground">可能已經過期或者被取消。</p>
          <Link
            to="/"
            className="inline-block h-11 px-5 leading-[44px] rounded-2xl bg-[#094E3C] text-white font-bold"
          >
            返去首頁
          </Link>
        </div>
      </AppLayout>
    );
  }
  return post.authorId === user.id ? <MyPostView post={post} /> : <PostDetailView post={post} />;
}

function TopBar({ title, onReport }: { title?: string; onReport?: () => void }) {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-30 bg-background px-3.5 pb-2 pt-[max(0.9rem,env(safe-area-inset-top))] flex items-center gap-3">
      <button
        onClick={() => (window.history.length > 1 ? window.history.back() : navigate({ to: "/" }))}
        aria-label="返回"
        className="w-[46px] h-[46px] grid place-items-center rounded-full bg-card"
      >
        <ArrowLeft className="w-6 h-6" strokeWidth={2.8} />
      </button>
      <div className="font-black text-[22px] flex-1 truncate">{title}</div>
      {onReport && (
        <button
          onClick={onReport}
          aria-label="舉報或封鎖"
          className="h-[46px] px-4 inline-flex items-center gap-1.5 rounded-full bg-card text-[15px] font-bold"
        >
          <Flag className="w-5 h-5" /> 舉報
        </button>
      )}
    </header>
  );
}

/** 標題以外嘅補充資料（唔重複標題） */
function detailLine(p: Post): string {
  const f = p.fields;
  switch (p.scenario) {
    case "parking":
      return p.direction === "have"
        ? [
            f.receiptAmount
              ? `單據消費 $${f.receiptAmount}${f.receiptSplit ? `（${f.receiptSplit}）` : ""}`
              : "",
            f.fragment ? "未夠數（要加埋其他單）" : "",
            f.receiptShop ? `${f.receiptShop}單` : "",
            f.receiptDate ? "今日單據（影相讀到）" : "",
            f.receiptCount && f.receiptCount !== "1 張" && !f.receiptSplit
              ? `${f.receiptCount}單`
              : "",
            f.receiptType ? String(f.receiptType) : "",
          ]
            .filter(Boolean)
            .join("・")
        : "";
    case "dining":
      return f.calling ? `餐廳叫緊 ${f.calling}` : "";
    case "offer":
      return "";
    case "groupbuy":
      return [
        f.note ? String(f.note) : "",
        p.needCount
          ? (() => {
              const left = Math.max(
                0,
                p.needCount - p.interests.filter((i) => i.status === "accepted").length,
              );
              return left > 0 ? `仲要 ${left} 人` : "人齊";
            })()
          : "",
      ]
        .filter(Boolean)
        .join("・");
  }
}

/** 唔支持炒飛：泊車單價錢高過參考價（商場時租 × 比例 × 鐘數）就講；冇時租資料就唔顯示 */
function FairPriceNote({ post, who }: { post: Post; who: "buyer" | "seller" }) {
  const { malls } = useAahMalls();
  const pc = postPriceCheck(
    post,
    getRules(),
    malls.find((m) => m.id === post.mallId),
  );
  if (!pc || pc.level === "ok") return null;
  return (
    <div
      data-testid="fair-price-note"
      className="text-sm rounded-2xl px-4 py-3 bg-amber-50 text-amber-900 border border-amber-200 leading-relaxed"
    >
      呢個價高過參考價 <b>${pc.ref}</b>（{pc.basis}）。
      {who === "buyer"
        ? "啱啱好唔支持炒飛。覺得佢炒賣，或者見面先話要加錢，可以撳右上角旗仔舉報。"
        : "啱啱好唔支持炒飛，價錢合理啲會快啲有人要。"}
    </div>
  );
}

/** 收埋嘅小字資料：備註、單據、多謝金講法 */
function SmallPrint({ post }: { post: Post }) {
  const line = detailLine(post);
  return (
    <>
      {line && <div className="text-[16px]">{line}</div>}
      {post.fields.remark && (
        <div className="text-[16px] bg-[#EFF5F1] rounded-2xl px-4 py-3 whitespace-pre-wrap break-words">
          {String(post.fields.remark)}
        </div>
      )}
      {post.scenario === "dining" && (post.price ?? 0) > 0 && (
        <div className="text-[15px] text-muted-foreground">
          ${post.price} 係多謝讓飛嗰位，唔係俾餐廳。
        </div>
      )}
      <div className="text-[15px] text-muted-foreground">
        {post.verifiedOnSite
          ? `放嗰陣 GPS 顯示喺 ${shortMall(post.mallName)}`
          : "放嗰陣未確認到位置"}
      </div>
    </>
  );
}

/* ================= 其他人嘅 post：詳情 + 有興趣 ================= */

function PostDetailView({ post }: { post: Post }) {
  const navigate = useNavigate();
  const { user } = useAahState();
  const { malls } = useAahMalls();
  const current = useCurrentMall(malls);
  const now = useNow(5000);
  const s = SCENARIOS[post.scenario];
  const mall = malls.find((m) => m.id === post.mallId);
  const [regOpen, setRegOpen] = useState(false);
  const [pending, setPending] = useState<{
    text: string;
    offer?: number;
    opts?: InterestOpts;
  } | null>(null);
  // 之前填過入場時間就照用
  const [entry, setEntry] = useState(() => {
    const t = getEntry(Date.now());
    return t ? new Date(t + 8 * 3600_000).toISOString().slice(11, 16) : "";
  });
  const [reEntry, setReEntry] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [myPrice, setMyPrice] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const geo = useGeo();
  const [eta, setEta] = useState<number | null>(null);

  const mine = post.interests.find((i) => i.userId === user.id);
  const [reportOpen, setReportOpen] = useState(false);
  const lastSent = useRef<{ text: string; at: number } | null>(null);

  // 已讀：開住畫面，對方講咗嘢就當睇咗
  const visible = useDocVisible();
  const markedRef = useRef<string | null>(null);
  const lastFromAuthor = mine?.messages.filter((x) => x.from !== user.id).at(-1);
  useEffect(() => {
    if (!visible || !chatOpen || !mine?.id || mine.status !== "pending" || !lastFromAuthor) return;
    if (lastFromAuthor.at <= (mine.buyerReadAt ?? 0)) return;
    const k = `${mine.id}:${lastFromAuthor.at}`;
    if (markedRef.current === k) return;
    markedRef.current = k;
    aah.markRead("interest", mine.id);
  }, [visible, chatOpen, mine?.id, mine?.status, lastFromAuthor?.at, mine?.buyerReadAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // 排第幾：每 10 秒問一次（睇唔到其他人嘅興趣，要問伺服器）
  const [queue, setQueue] = useState<{ ahead: number; total: number } | null>(null);
  const pendingMine = mine?.status === "pending";
  useEffect(() => {
    if (!pendingMine || !visible) return;
    let alive = true;
    const load = () => void aah.queuePosition(post.id).then((q) => alive && setQueue(q));
    load();
    const t = setInterval(load, 10000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [post.id, pendingMine, visible, mine?.messages.length]);

  // 對方揀咗你 → 去配對畫面
  useEffect(() => {
    if (mine?.status === "accepted" && post.matchId) {
      
      navigate({ to: "/match/$matchId", params: { matchId: post.matchId } });
    }
  }, [mine?.status, post.matchId, navigate]);

  // 要喺同一個商場；置頂推到嚟嘅附近商場 post 都接得（泊車除外）
  const inRange = useMemo(() => {
    // 正式上線（唔准測試位置）：一定要 GPS 確認喺商場先接得
    if (!current.mall || (current.test && !testLocationAllowed())) return false;
    if (current.mall.id === post.mallId) return true;
    if (!s.pushNearby || !mall) return false;
    return nearbyMalls(malls, mall).some((m) => m.id === current.mall!.id);
  }, [current.mall, post.mallId, s.pushNearby, mall, malls]);

  const banned = isBanned(user);
  const open = post.status === "open" && post.leaveAt > now;

  // 我去緊
  const enRouteOk = acceptsEnRoute(post);
  const myDist =
    geo.status === "ok" && geo.lat != null && geo.lng != null && mall
      ? distanceM(geo.lat, geo.lng, mall.lat, mall.lng)
      : null;
  const choices = etaChoices(post.leaveAt, now, myDist);
  function goEnRoute(m: number) {
    const g = geoStore.get();
    if (g.status !== "ok" || g.lat == null || g.lng == null) {
      void geoStore.start();
      toast("要開定位，計你距離商場幾遠", { description: "開咗再撳一次" });
      return;
    }
    send(`我去緊，大約 ${m} 分鐘到`, undefined, { etaMin: m, coords: { lat: g.lat, lng: g.lng } });
  }

  function send(text: string, off?: number, opts?: InterestOpts) {
    // 防連撳：同一句 5 秒內唔重複發送
    const t0 = Date.now();
    if (lastSent.current && lastSent.current.text === text && t0 - lastSent.current.at < 5000)
      return;
    lastSent.current = { text, at: t0 };
    const me = aah.get().user;
    if (isBanned(me)) return;
    // 喺場撳：話俾伺服器知（之前講咗去緊嘅，會轉做已喺場）
    const o = opts ?? (inRange && current.verified ? { onSite: true } : undefined);
    if (!me.registered) {
      setPending({ text, offer: off, opts: o });
      setRegOpen(true);
      return;
    }
    void doExpress(text, off, o);
  }

  async function doExpress(text: string, off?: number, opts?: InterestOpts) {
    try {
      const matchId = await aah.expressInterest(post.id, text, off, opts);
      if (matchId) {
        
        navigate({ to: "/match/$matchId", params: { matchId } });
      }
    } catch (e) {
      toast.error(aahErrorText(e));
    }
  }

  // 張單換到幾多個鐘：出 post 時有計就用；冇就按今日商場規則同單據金額計（唔夠門檻 = 0）
  const receiptQuote = useMemo(() => {
    if (post.scenario !== "parking" || post.direction !== "have" || !mall) return null;
    const amt = Number(post.fields.receiptAmount ?? 0);
    return amt > 0 ? quoteParkingReceipt(mall, amt, now) : null;
  }, [post, mall, now]);
  const offeredHours = Number(post.fields.hours ?? 0) || receiptQuote?.hours || 0;
  const cantRedeem =
    (!!post.fields.fragment || !!receiptQuote?.belowThreshold) && !Number(post.fields.hours ?? 0);
  const stack = stackRule(mall?.stacking);
  const minSpend = Number(post.fields.minSpend ?? 0) || receiptQuote?.minThreshold || 0;

  // 入場時間由用家自己揀（唔估；開 app 嗰下唔等於入場時間）
  const parkingCalc = useMemo(() => {
    if (post.scenario !== "parking" || post.direction !== "have" || !mall || !entry || cantRedeem)
      return null;
    const m = entry.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const hkNow = new Date(now + 8 * 3600 * 1000);
    let ts =
      Date.UTC(
        hkNow.getUTCFullYear(),
        hkNow.getUTCMonth(),
        hkNow.getUTCDate(),
        Number(m[1]),
        Number(m[2]),
      ) -
      8 * 3600 * 1000;
    if (ts > now) ts -= 24 * 3600 * 1000;
    saveEntry(ts);
    return buyerParkingSaving(mall, offeredHours, ts, now);
  }, [post, mall, entry, now, offeredHours, cantRedeem]);
  // 「N 個鐘前入」：入場時間取下一分鐘，等而家計啱 N 個鐘（唔好因為秒數多咗計多一個鐘）
  const hoursAgo = (h: number) => {
    const d = new Date(now - h * 3600000 + 60000 + 8 * 3600 * 1000);
    return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  };

  function chatSend(t: string) {
    if (CONTACT_RE.test(t)) toast.warning(CONTACT_WARNING, { duration: 6000 });
    send(t);
  }

  // 夾單：講明平分而又計到數，就要填自己嗰件幾錢，應承之前已經知俾幾多
  const group = post.scenario === "groupbuy";
  const needPrice =
    group &&
    post.fields.split === "half" &&
    ((post.needCount ?? 1) > 1 ? post.fields.deal === "買二送一" : dealSaving(post.fields, 100, 100) != null);
  const joiner = needPrice && Number(myPrice) > 0 ? Number(myPrice) : null;
  const short = group ? splitOf(post, joiner, false).short : 0;
  const role = group || authorRole(post.direction) === "giver" ? "take" : "give";

  const joinWord = post.scenario === "groupbuy" ? "我夾" : "有興趣";

  const report = (
    <ReportBlockSheet
      open={reportOpen}
      onClose={() => setReportOpen(false)}
      targets={[{ userId: post.authorId, name: post.authorName }]}
      postId={post.id}
      onBlocked={() => navigate({ to: "/", replace: true })}
    />
  );
  const mallShort = shortMall(post.mallName);

  // 撳咗有興趣：成版淨係講一件事 —— 等佢揀
  if (mine?.status === "pending" && open) {
    const last = mine.messages.at(-1);
    const seen = !!last && last.from === user.id && (mine.authorReadAt ?? 0) >= last.at;
    const unread = !!lastFromAuthor && lastFromAuthor.at > (mine.buyerReadAt ?? 0);
    return (
      <AppLayout hideNav tint="#094E3C">
        {report}
        <div className="text-white px-5 pt-[max(1rem,env(safe-area-inset-top))] flex flex-col items-center text-center">
          <div className="w-full flex justify-between">
            <button
              onClick={() => navigate({ to: "/" })}
              aria-label="返回"
              className="w-[46px] h-[46px] grid place-items-center rounded-full bg-[#1C6350]"
            >
              <ArrowLeft className="w-6 h-6" strokeWidth={2.8} />
            </button>
            <button
              onClick={() => setReportOpen(true)}
              aria-label="舉報或封鎖"
              className="h-[46px] px-4 inline-flex items-center gap-1.5 rounded-full bg-[#1C6350] text-[15px] font-bold"
            >
              <Flag className="w-5 h-5" /> 舉報
            </button>
          </div>
          <h1 className="text-[30px] font-black mt-3">等 {post.authorName} 揀你</h1>
          <div className="text-[18px] font-black text-[#FEE64E]">未約好，唔好出發住</div>
          <div className="text-[17px] text-[#CFE3DA] mt-1" data-testid="queue">
            {queue && queue.total > 1
              ? queue.ahead === 0
                ? "你排第一"
                : `前面仲有 ${queue.ahead} 個人`
              : seen
                ? "佢睇咗喇"
                : "有消息即刻通知你"}
          </div>
          {group ? (
            <div className="w-full mt-4">
              <GroupCard post={post} joiner={mine.offer} amAuthor={false} other={post.authorName} meId={user.id} />
            </div>
          ) : (
            <>
              <div className="py-6">
                <Radar who={post.authorName} />
              </div>
              <div className="text-[17px] font-bold">
                {rowTitle(post)}
                {priceLabel(post) ? `・${priceLabel(post)}` : ""}
              </div>
            </>
          )}
          <div className="text-[15px] text-[#CFE3DA] mt-1">佢最遲 {fmtClock(post.leaveAt)} 揀，之後自動取消</div>
          {!inRange && mine.enRoute && mine.etaAt && (
            <div className="text-[15px] text-[#FEE64E] mt-1">
              你話咗 {fmtClock(mine.etaAt)} 前到 {mallShort}
            </div>
          )}
          <div className="w-full text-left text-[#10352A] mt-4">
            <PushPrompt reason="佢一揀你就通知你。" />
          </div>
        </div>
        <BottomBar>
          <ChatRow
            messages={mine.messages}
            meId={user.id}
            nameOf={() => post.authorName}
            unread={unread}
            onOpen={() => setChatOpen(true)}
          />
          <Link
            to="/"
            className="w-full h-[56px] rounded-full bg-[#094E3C] text-white grid place-items-center text-[18px] font-black"
          >
            睇吓其他
          </Link>
          <button
            onClick={() =>
              aah.withdrawInterest(post.id).then(
                () => done("收返咗，唔會罰"),
                (e) => toast.error(aahErrorText(e)),
              )
            }
            className="w-full h-10 text-[16px] text-muted-foreground"
            data-testid="withdraw-interest"
          >
            唔要喇（唔會罰）
          </button>
        </BottomBar>
        <ChatSheet
          open={chatOpen}
          onClose={() => setChatOpen(false)}
          title={post.authorName}
          messages={mine.messages}
          meId={user.id}
          nameOf={() => post.authorName}
          isRead={(at) => (mine.authorReadAt ?? 0) >= at}
          presets={["你仲喺唔喺度？", "我喺附近", "幾時方便？"]}
          onSend={chatSend}
          scenario={post.scenario}
          onReport={() => {
            setChatOpen(false);
            setReportOpen(true);
          }}
        />
      </AppLayout>
    );
  }

  return (
    <AppLayout hideNav>
      <TopBar onReport={() => setReportOpen(true)} />
      {report}
      <HowFirst key={howOpen ? "open" : "auto"} id={post.scenario} role={role} force={howOpen} onClose={() => setHowOpen(false)} />
      <div className="px-5 pt-1 pb-4 space-y-4">
        {group ? (
          <div className="bg-[#094E3C] text-white rounded-[28px] p-5 space-y-4">
            <PathBar step={0} dark />
            <div>
              <h1 className="text-[27px] font-black leading-tight">{post.authorName} 搵人夾</h1>
              <div className="text-[17px] font-bold">{fmtClock(post.leaveAt)} 截止搵人</div>
            </div>
          </div>
        ) : (
          <TicketHero post={post} mall={mall} now={now} />
        )}
        {group && <GroupCard post={post} joiner={joiner} amAuthor={false} other={post.authorName} />}
        {needPrice && open && !mine && (
          <div className="bg-card rounded-[26px] p-4 space-y-3" data-testid="my-item-price">
            <div className="text-[20px] font-black">你買嗰件幾錢？</div>
            <Money label="" value={myPrice} onChange={setMyPrice} ph={`例如 ${short > 0 ? short : 500}`} />
            {short > 0 && <div className="text-[16px] font-bold">仲差 ${short} 先夠數</div>}
          </div>
        )}
        {!group && <FactRow
          place={`${mallShort}${post.scenario === "parking" ? " 停車場" : ""}`}
          until={post.scenario === "dining" ? `約 ${fmtClock(post.leaveAt)} 叫號` : `${fmtClock(post.leaveAt)} 落架`}
          pay={post.price ? payLabel(post.payMethods).replace(/／/g, "/") || undefined : undefined}
        />}
        {post.fields.today === "1" && <div className="text-[16px] font-black text-center text-[#B3261E]">張券今日到期</div>}
        {post.scenario === "offer" && post.direction === "have" && (
          <div className="bg-card rounded-[22px] px-4 py-3 text-[16px] space-y-0.5" data-testid="offer-terms">
            <div>
              到期：<b>{post.fields.today === "1" || /今日到期/.test(String(post.fields.title ?? "")) ? "今日" : post.fields.today === "0" ? "唔係今日，見面睇清楚" : "冇寫，問清楚先"}</b>
            </div>
            <div>
              限制：<b>{post.fields.remark ? String(post.fields.remark) : "冇寫，問清楚先（最低消費、邊間分店）"}</b>
            </div>
          </div>
        )}
        {!group && <StepPics scenario={post.scenario} price={post.price} role={role} onOpen={() => setHowOpen(true)} />}
        <FairPriceNote post={post} who="buyer" />

        {post.scenario === "parking" &&
          post.direction === "have" &&
          receiptCountNote(post.fields.receiptCount, "taker", mall?.stacking) && (
            <div className="text-[15px] rounded-2xl px-4 py-3 bg-amber-50 text-amber-900 border border-amber-200">
              ⚠️ {receiptCountNote(post.fields.receiptCount, "taker", mall?.stacking)}
            </div>
          )}

        {cantRedeem && minSpend > 0 && (
          <div
            data-testid="cant-redeem"
            className="text-sm rounded-2xl px-4 py-3 bg-amber-50 text-amber-900 border border-amber-200 space-y-1"
          >
            <div>
              <b>未夠數：呢張單自己一張換唔到泊車。</b>
              {`${post.mallName}今日要消費滿 $${minSpend} 先換到，呢張單 $${String(post.fields.receiptAmount)}，差 $${Math.max(0, Math.ceil(minSpend - Number(post.fields.receiptAmount ?? 0)))}。`}
            </div>
            <div>
              {stack.max === 1
                ? "呢個商場資料顯示唔准幾張單加埋計，可能換唔到。"
                : stack.known
                  ? `商場准最多 ${stack.max} 張唔同舖嘅單加埋計${stack.minEach ? `（每張最少 $${stack.minEach}）` : ""}：你有今日另一間舖嘅單加埋就換到。`
                  : "未知商場收唔收幾張單加埋計，接之前問清楚商場。"}
            </div>
          </div>
        )}
        {parkingCalc === null &&
          !cantRedeem &&
          post.scenario === "parking" &&
          post.direction === "have" && (
            <Fold title="計吓我實際慳幾多" open={reEntry}>
              <label className="flex items-center gap-3 text-[17px] font-black">
                幾點入場？
                <input
                  type="time"
                  aria-label="入場時間"
                  onChange={(e) => e.target.value && setEntry(e.target.value)}
                  className="flex-1 h-[54px] px-4 rounded-[18px] bg-[#EFF5F1] text-[18px] font-bold outline-none"
                />
              </label>
              <div className="text-[15px]">唔記得？揀個大約</div>
              <div className="flex gap-2 flex-wrap">
                {[1, 2, 3].map((h) => (
                  <Chip key={h} onClick={() => setEntry(hoursAgo(h))}>
                    {h} 個鐘前入
                  </Chip>
                ))}
              </div>
            </Fold>
          )}
        {parkingCalc && (
          <div
            className={cn(
              "rounded-2xl p-4 text-sm space-y-1",
              // 慳到：綠；打和：灰；蝕：橙紅，唔好用綠色令人以為係好消息
              !post.price || parkingCalc.saving > post.price
                ? "bg-[#E3F5EC] text-[#0B5C43]"
                : parkingCalc.saving === post.price
                  ? "bg-muted text-foreground"
                  : "bg-[#FDECE6] text-[#9A3412]",
            )}
          >
            <div className="font-black text-[22px] leading-tight">
              {!post.price || parkingCalc.saving > post.price
                ? `實慳 $${parkingCalc.saving - (post.price ?? 0)}`
                : parkingCalc.saving === post.price
                  ? "啱啱打和，慳唔到"
                  : `唔抵，蝕 $${post.price - parkingCalc.saving}`}
            </div>
            <div className="text-[15px]">
              {entry} 入場，泊咗 {parkingCalc.parked} 個鐘要 ${parkingCalc.fee}，張單慳 ${parkingCalc.saving}
              {post.price ? `，俾佢 $${post.price}` : ""}
            </div>
            <div className="text-[15px]">{fmtClock(parkingCalc.nextChargeAt)} 後計多一個鐘</div>
            {parkingCalc.payAfter > 0 && (
              <div className="text-[15px]">停車場仲要俾 ${parkingCalc.payAfter}</div>
            )}
            <button
              onClick={() => {
                setEntry("");
                setReEntry(true);
              }}
              className="text-[15px] underline"
            >
              改入場時間
            </button>
          </div>
        )}

        <Fold title="詳細同注意事項">
          <SmallPrint post={post} />
          {post.scenario === "parking" ? (
            <ParkingHandover mall={mall} />
          ) : (
            <div className="text-[15px]">{s.handoverHint}。</div>
          )}
          <ScenarioTips
            scenario={post.scenario}
            role={
              post.direction === "join"
                ? "taker"
                : authorRole(post.direction) === "giver"
                  ? "taker"
                  : "giver"
            }
            mall={mall}
            title="接之前要知"
          />
        </Fold>
      </div>

      {/* 底部動作 */}
      <BottomBar>
        {!open ? (
          <div className="text-center text-sm font-semibold bg-card rounded-2xl py-4">
            {post.status === "matched" ? "已經俾咗人" : "呢個 post 已經結束"}
          </div>
        ) : banned ? (
          <div className="text-center text-sm bg-card rounded-2xl p-4">
            你暫停緊配對，暫時唔可以接 post。
            <Link to="/me" className="underline font-semibold">
              申訴
            </Link>
          </div>
        ) : mine?.status === "declined" ? (
          <div className="text-center text-sm bg-card rounded-2xl p-4">
            唔好意思，對方已經俾咗人
          </div>
        ) : !inRange && mine?.enRoute && mine.etaAt ? (
          <div className="bg-card rounded-2xl p-4 text-center space-y-1 shadow-lg">
            <div className="font-bold">
              你話咗 {fmtClock(mine.etaAt)} 前到 {post.mallName}
            </div>
            <div className="text-xs text-muted-foreground">
              去到商場會自動話對方知你到咗。過咗 {fmtClock(mine.etaAt + LATE_GRACE_MIN * 60000)}{" "}
              都未到，對方可以取消，會記你一次遲到。
            </div>
          </div>
        ) : !inRange && enRouteOk && !mine ? (
          <div className="bg-card rounded-2xl p-4 space-y-3 shadow-lg">
            <div>
              <div className="font-black text-[18px]">未到 {mallShort}？話佢知你去緊</div>
              {myDist != null && (
                <div className="text-[15px] text-muted-foreground">你離呢度約 {fmtKm(myDist)}</div>
              )}
            </div>
            {choices.length === 0 ? (
              <div className="text-sm text-amber-800">
                趕唔切喇：{fmtClock(post.leaveAt)} 就完{myDist != null && myDist > 1200 ? `，你離 ${fmtKm(myDist)}` : ""}
              </div>
            ) : (
              <>
                <div className="flex gap-2 flex-wrap">
                  {choices.map((m) => (
                    <Chip key={m} active={eta === m} onClick={() => setEta(m)}>
                      {m} 分鐘到
                    </Chip>
                  ))}
                </div>
                <div className="text-[14px] text-muted-foreground">
                  應承咗就要到；無故唔嚟，重犯會暫停配對。
                </div>
                <button
                  disabled={eta == null}
                  onClick={() => eta != null && goEnRoute(eta)}
                  className="w-full h-[56px] rounded-full bg-[#FDB801] text-[#10352A] text-[18px] font-black disabled:opacity-50"
                >
                  {eta != null ? `我去緊・${fmtClock(now + eta * 60000)} 前到` : "揀幾耐到"}
                </button>
              </>
            )}
          </div>
        ) : !inRange ? (
          <div className="text-center text-sm bg-card rounded-2xl p-4 space-y-3 shadow-lg">
            <div>
              去到 {post.mallName}
              {s.pushNearby ? " 或者附近商場" : ""} 就撳得「{joinWord}」
              {current.test && !testLocationAllowed()
                ? "（GPS 確認咗你喺度就得）"
                : !enRouteOk && post.scenario !== "groupbuy"
                  ? "（對方揀咗只限喺場嘅人）"
                  : ""}
            </div>
            {geo.status !== "ok" && (
              <button
                onClick={() => {
                  if (!user.onboarded) aah.updateUser({ onboarded: true });
                  void geoStore.start();
                }}
                className="w-full h-[56px] rounded-full bg-[#FDB801] text-[#10352A] text-[18px] font-black"
              >
                我已經喺度：用定位確認
              </button>
            )}
          </div>
        ) : (
          <>
            <button
              onClick={() => send(joinWord, joiner ?? undefined)}
              disabled={!!mine || (needPrice && !joiner) || short > 0}
              className="w-full h-[60px] rounded-full bg-[#FDB801] text-[#10352A] font-black text-[21px] disabled:opacity-60 active:scale-[0.98] transition-transform"
            >
              {mine
                ? "已經話咗有興趣"
                : post.price != null && post.price > 0
                  ? `${joinWord}・$${post.price}`
                  : post.scenario === "groupbuy"
                    ? needPrice && !joiner
                      ? "填咗你嗰件幾錢先"
                      : short > 0
                        ? `仲差 $${short}，夾唔到`
                        : "我想夾"
                    : `${joinWord}・免費`}
            </button>
            {!mine && (
              <div className="text-[15px] text-muted-foreground text-center">
                {post.autoAccept ? "一撳就即刻配對，之後再約實" : "撳咗未算約好，隨時收返，唔會罰"}
              </div>
            )}
          </>
        )}
      </BottomBar>

      <RegisterSheet
        open={regOpen}
        onClose={() => setRegOpen(false)}
        reason={`登記完會即刻話俾${post.authorName}知你${post.scenario === "groupbuy" ? "想夾" : "想要"}`}
        onDone={() => {
          setRegOpen(false);
          if (pending) void doExpress(pending.text, pending.offer, pending.opts);
          setPending(null);
        }}
      />
    </AppLayout>
  );
}

/* ================= 自己嘅 post：等待畫面 ================= */

function MyPostView({ post }: { post: Post }) {
  const navigate = useNavigate();
  const { posts, user } = useAahState();
  const { malls } = useAahMalls();
  const now = useNow(5000);
  const [pinOpen, setPinOpen] = useState(false);
  const [askBack, setAskBack] = useState(false);
  const [sureNo, setSureNo] = useState<string | null>(null);
  const [calling, setCalling] = useState("");
  const [callMins, setCallMins] = useState<number | null>(null);
  const group = post.scenario === "groupbuy";
  const thing = post.scenario === "dining" ? "張飛" : post.scenario === "offer" ? "張券" : group ? "個夾單" : "張單";
  const s = SCENARIOS[post.scenario];
  const mall = malls.find((m) => m.id === post.mallId);
  const pinned = (post.pinnedUntil ?? 0) > now;
  const touched = post.hadInterest || post.interests.length > 0;
  // 今日到期嘅券，唔可以加到聽日
  const inDay = (t: number) => post.fields.today !== "1" || hkDay(t) === hkDay(post.createdAt);
  const extendUsed = touched && (post.extendedAfter ?? 0) >= 1;
  const pending = sortInterests(post.interests.filter((i) => i.status === "pending"));
  const [reportTarget, setReportTarget] = useState<{ userId: string; name: string } | null>(null);
  const suggested = pending.length > 1 ? suggestedInterest(pending) : undefined;
  const age = now - post.createdAt;
  const pinEnabled = getRules().pinEnabled;
  const showPinPrompt =
    pinEnabled &&
    post.status === "open" &&
    !pinned &&
    post.interests.length === 0 &&
    age >= PIN_PROMPT_AFTER_MIN * 60000;

  // 已讀：開住自己個 post，有興趣嘅人講嘢就當睇咗
  const visible = useDocVisible();
  const markedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!visible || post.status !== "open") return;
    for (const it of pending) {
      const last = it.messages.at(-1);
      if (!it.id || !last || last.from === user.id || last.at <= (it.authorReadAt ?? 0)) continue;
      const k = `${it.id}:${last.at}`;
      if (markedRef.current.has(k)) continue;
      markedRef.current.add(k);
      aah.markRead("interest", it.id);
    }
  }, [pending, visible, post.status, user.id]);

  useEffect(() => {
    if (post.status === "matched" && post.matchId)
      navigate({ to: "/match/$matchId", params: { matchId: post.matchId } });
  }, [post.status, post.matchId, navigate]);

  // 減價提示：有價錢、放咗 10 分鐘、冇人有興趣；每次減完 10 分鐘內唔再出
  const lastDrop = post.fields.priceDropAt ? Date.parse(String(post.fields.priceDropAt)) : 0;
  const showDropPrompt =
    post.status === "open" &&
    (post.price ?? 0) > 0 &&
    post.interests.length === 0 &&
    age >= 10 * 60000 &&
    now - lastDrop >= 10 * 60000;
  const dropOptions = (() => {
    const pr = post.price ?? 0;
    const opts = [pr - 5, pr - 10].filter((v) => v > 0);
    return [...opts.slice(0, 2), ...(pr <= 10 ? [0] : [])];
  })();

  const joined =
    post.scenario === "groupbuy" && post.matchId
      ? post.interests.filter((i) => i.status === "accepted").length
      : 0;
  const mode = useAahMode();

  async function act(p: Promise<unknown>, ok?: string) {
    try {
      await p;
      if (ok) done(ok);
    } catch (e) {
      toast.error(aahErrorText(e));
    }
  }

  async function accept(userId: string, price?: number) {
    try {
      const matchId = await aah.acceptInterest(post.id, userId, price);
      if (matchId && post.scenario !== "groupbuy")
        navigate({ to: "/match/$matchId", params: { matchId } });
    } catch (e) {
      toast.error(aahErrorText(e));
    }
  }

  return (
    <AppLayout hideNav>
      <ReportBlockSheet
        open={!!reportTarget}
        onClose={() => setReportTarget(null)}
        targets={reportTarget ? [reportTarget] : []}
        postId={post.id}
      />
      <header className="bg-[#094E3C] text-white px-5 pb-6 rounded-b-[34px] pt-[max(0.9rem,env(safe-area-inset-top))]">
        <button
          onClick={() => navigate({ to: "/give" })}
          aria-label="返回"
          className="w-[46px] h-[46px] -ml-1.5 grid place-items-center rounded-full bg-[#1C6350]"
        >
          <ArrowLeft className="w-6 h-6" strokeWidth={2.8} />
        </button>
        {post.status !== "open" ? (
          <h1 className="text-[28px] font-black mt-2">
            {post.status === "expired"
              ? `過咗時間，${thing}已落架`
              : post.status === "cancelled"
                ? "收返咗"
                : "約咗人"}
          </h1>
        ) : pending.length ? (
          <>
            <h1 className="text-[32px] font-black mt-2 leading-tight">
              <b className="text-[42px] text-[#FEE64E]">{pending.length}</b> 個人想{group ? "夾" : "要"}
            </h1>
            <div className="text-[17px] font-bold">{fmtClock(post.leaveAt)} 前揀就得</div>
          </>
        ) : (
          <div className="text-center -mt-6" data-testid="posted-next">
            <Radar />
            <h1 className="text-[26px] font-black mt-2">{group ? "搵緊人同你夾" : "放咗喇，等緊人"}</h1>
            <div className="text-[50px] font-black leading-none text-[#FEE64E] mt-1" data-testid="off-at">
              {fmtClock(post.leaveAt)}
            </div>
            <div className="text-[17px] font-bold mt-1">
              {group ? "截止搵人" : "到時自動落架"}・{fmtLeft(post.leaveAt - now)}
            </div>
            <div className="text-[15px] text-[#CFE3DA]">
              {touched && post.interests.every((i) => i.status !== "accepted") ? "之前想要嗰位走咗，繼續搵緊；有人要會通知你" : "可以繼續行街，有人要會通知你"}
            </div>
          </div>
        )}
      </header>
      <div className="px-4 pt-4 pb-10 space-y-3">
        {post.status === "open" ? (
          <>
            {group && pending.length === 0 && <GroupCard post={post} amAuthor />}
            {pinned && (
              <div className="text-[15px] font-bold text-center">
                置頂中・仲有 {Math.max(1, Math.round(((post.pinnedUntil ?? 0) - now) / 60000))} 分鐘
              </div>
            )}
            {post.scenario === "groupbuy" && joined > 0 && (
              <div className="bg-card rounded-[22px] p-4 flex items-center justify-between gap-3">
                <span className="text-[17px] font-black">
                  {groupLeft(post) > 0 ? `夾咗 ${joined} 個，仲爭 ${groupLeft(post)} 個` : "人齊喇"}
                </span>
                {post.matchId && (
                  <Link
                    to="/match/$matchId"
                    params={{ matchId: post.matchId }}
                    className="h-11 px-4 rounded-full bg-[#FDB801] font-black grid place-items-center shrink-0"
                  >
                    去傾偈
                  </Link>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="bg-card rounded-[22px] p-4 space-y-3">
            <div className="text-[18px] font-black">
              {rowTitle(post)}
              {priceLabel(post) ? `・${priceLabel(post)}` : ""}・{shortMall(post.mallName)}
            </div>
            {post.status === "expired" && !extendUsed && (
              <div className="flex items-center justify-between">
                <span className="text-[17px] font-bold">照舊再放？</span>
                {touched && <span className="bg-[#FFE2D6] text-[#8A2E12] rounded-full px-3.5 py-1 text-[15px] font-black">最後一次</span>}
              </div>
            )}
            {post.status === "expired" && extendUsed && (
              <div className="text-[17px] font-bold text-center">已經加過一次時間，想再放就重新開單</div>
            )}
            {post.status === "expired" && !extendUsed && !inDay(now + 15 * 60000) && (
              <div className="text-[17px] font-bold text-center">張券今日到期，唔可以再放</div>
            )}
            {post.status === "expired" && !extendUsed && inDay(now + 15 * 60000) && (
              <div className="flex gap-2">
                {/* 有人撳過就淨係可以再放多一次（伺服器都會擋） */}
                <button
                  onClick={() => act(aah.extendPost(post.id, 15))}
                  className="flex-1 h-14 rounded-full bg-[#FDB801] text-[17px] font-black"
                >
                  再放到 {fmtClock(now + 15 * 60000)}
                </button>
                <button
                  hidden={!inDay(now + 30 * 60000)}
                  onClick={() => act(aah.extendPost(post.id, 30))}
                  className="flex-1 h-14 rounded-full bg-[#FDB801] text-[17px] font-black"
                >
                  再放到 {fmtClock(now + 30 * 60000)}
                </button>
              </div>
            )}
            {post.matchId && (
              <Link
                to="/match/$matchId"
                params={{ matchId: post.matchId }}
                className="block text-center h-11 leading-[44px] rounded-2xl bg-[#FDB801] font-bold"
              >
                去配對畫面
              </Link>
            )}
          </div>
        )}

        {post.status === "open" && !extendUsed && !inDay(post.leaveAt + 15 * 60000) && (
          <div className="text-[15px] text-center font-bold">張券今日到期，唔可以再加時</div>
        )}
        {post.status === "open" && !extendUsed && inDay(post.leaveAt + 15 * 60000) && (
          <section className="space-y-2" data-testid="extend">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[19px] font-black">{post.scenario === "dining" ? "叫慢咗，遲啲先到？" : "想等耐啲？"}</h2>
              {touched && <span className="bg-[#FFE2D6] text-[#8A2E12] rounded-full px-3.5 py-1 text-[15px] font-black">最後一次</span>}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[15, 30].filter((n) => inDay(post.leaveAt + n * 60000)).map((n) => (
                <button
                  key={n}
                  onClick={() => act(aah.extendPost(post.id, n), `改咗，${fmtClock(post.leaveAt + n * 60000)} 先${group ? "截止" : "落架"}`)}
                  className="h-[84px] rounded-[24px] bg-card flex flex-col items-center justify-center"
                >
                  <span className="text-[16px] font-bold">加 {n} 分鐘</span>
                  <span className="text-[23px] font-black leading-tight">
                    {group && meetAtOf(post) ? `改 ${fmtClock(meetAtOf(post)! + n * 60000)} 見` : `到 ${fmtClock(post.leaveAt + n * 60000)}`}
                  </span>
                </button>
              ))}
            </div>
            <div className="text-[15px] text-center text-muted-foreground">
              {pending.length ? "加咗會通知等緊嘅人，佢唔想等可以走" : touched ? "有人撳過，所以淨係可以加多一次" : "冇人要之前加幾多次都得；有人要之後，最多加多一次"}
            </div>
          </section>
        )}
        {post.status === "open" && extendUsed && (
          <div className="text-[15px] text-center font-bold">加時用晒，{fmtClock(post.leaveAt)} {group ? "截止" : "落架"}</div>
        )}
        {post.status === "open" && post.scenario === "dining" && (
          <Fold title={`叫到幾號？${post.fields.calling ? `而家寫 ${post.fields.calling}` : ""}`} testid="update-calling">
            <input
              value={calling}
              onChange={(e) => setCalling(e.target.value.slice(0, 10))}
              placeholder="而家叫到，例如 A035"
              aria-label="而家叫到幾號"
              className="w-full h-[54px] rounded-[18px] bg-[#EFF5F1] px-4 text-[18px] font-bold outline-none"
            />
            <div className="text-[16px] font-bold">仲有幾耐叫到你張？</div>
            <div className="flex flex-wrap gap-2">
              {[3, 5, 7, 10, 15, 20].filter((n) => now + n * 60000 <= post.leaveAt).map((n) => (
                <Chip key={n} active={callMins === n} onClick={() => setCallMins(callMins === n ? null : n)}>
                  {n} 分鐘
                </Chip>
              ))}
            </div>
            {callMins && (
              <div className="text-[16px] font-bold">{fmtClock(now + callMins * 60000)} 叫到你，到時自動落架</div>
            )}
            <button
              disabled={!calling.trim() && !callMins}
              onClick={() => {
                void act(aah.updateCalling(post.id, calling.trim() || String(post.fields.calling ?? ""), callMins ?? undefined), "改咗，等緊嘅人會知");
                setCalling("");
                setCallMins(null);
              }}
              className="w-full h-[54px] rounded-full bg-[#094E3C] text-white text-[18px] font-black disabled:bg-[#E6EAE4] disabled:text-[#4C6459]"
            >
              更新叫號
            </button>
            <button onClick={() => act(aah.cancelPost(post.id), "落咗架")} className="w-full h-11 text-[16px] font-bold underline underline-offset-4">
              已經過咗號，落架
            </button>
          </Fold>
        )}

        {/* 冇人理：自己減價，減完再推俾附近嘅人（取代講價） */}
        {showDropPrompt && (
          <div
            className="bg-[#FFF6CC] border border-[#FDB801] rounded-2xl p-4 space-y-2"
            data-testid="price-drop"
          >
            <div className="font-black text-[17px]">未有人要，減少少？</div>
            <div className="flex flex-wrap gap-2">
              {dropOptions.map((v) => (
                <button
                  key={v}
                  onClick={() =>
                    void act(
                      aah.lowerPrice(post.id, v),
                      v === 0 ? "已改做免費，再推咗俾附近嘅人" : `已減到 $${v}，再推咗俾附近嘅人`,
                    )
                  }
                  className="h-11 px-4 rounded-2xl bg-[#094E3C] text-white font-bold"
                >
                  {v === 0 ? "改做免費" : `減到 $${v}`}
                </button>
              ))}
            </div>
          </div>
        )}
        {showPinPrompt && (
          <div className="bg-[#FFF6CC] border border-[#FDB801] rounded-2xl p-4 space-y-2">
            <div className="font-bold">15 分鐘都未有人理</div>
            <div className="text-sm">
              置頂 15 分鐘，同時推送俾而家喺{s.pushNearby ? "呢度同附近商場" : ` ${post.mallName} `}
              嘅人？
            </div>
            <button
              onClick={() => setPinOpen(true)}
              className="h-11 px-4 rounded-2xl bg-[#094E3C] text-white font-bold"
            >
              {pinIsFree(mode) ? "免費置頂 15 分鐘" : "置頂 15 分鐘"}
            </button>
          </div>
        )}

        {/* 有興趣名單 */}
        {post.status === "open" && (
          <section className="space-y-3">
            {pending.map((it) => {
              const last = it.messages.filter((m) => !["有興趣", "我夾"].includes(m.text)).at(-1);
              return (
                <div
                  key={it.userId}
                  className="bg-card rounded-[24px] p-4 space-y-3 shadow-[var(--shadow-card)]"
                >
                  <div className="flex items-center gap-3">
                    <Face name={it.name} />
                    <div className="flex-1 min-w-0">
                      <div className="text-[19px] font-black truncate flex items-center gap-1.5">
                        <span className="truncate">{it.name}</span>
                        {suggested?.userId === it.userId && (
                          <span className="text-[13px] font-black bg-[#FEE64E] px-2 py-0.5 rounded-full shrink-0">
                            建議
                          </span>
                        )}
                      </div>
                      <div className="text-[15px] font-bold text-[#14704F] leading-snug">
                        {it.enRoute
                          ? `去緊・${it.etaAt ? `${fmtClock(it.etaAt)} 到` : ""}`
                          : "喺場"}
                        {it.completed != null &&
                          `・${it.completed > 0 ? `成功 ${it.completed} 次` : "第一次用"}`}
                        {(it.noShows ?? 0) > 0 && (
                          <span className="text-destructive">・失約 {it.noShows} 次</span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => accept(it.userId, post.price ?? undefined)}
                      className="h-[52px] px-5 rounded-full bg-[#FDB801] text-[18px] font-black shrink-0 active:scale-95 transition-transform"
                    >
                      {group ? ((post.needCount ?? 1) > 1 ? "收佢" : "揀佢") : "揀佢"}
                    </button>
                  </div>
                  {group && <GroupCard post={post} joiner={it.offer} amAuthor other={it.name} />}
                  {last && (
                    <div className="text-[16px] bg-[#EFF5F1] rounded-2xl px-4 py-2.5 break-words">
                      {last.from === user.id ? "你：" : ""}
                      {last.text}
                    </div>
                  )}
                  {it.messages.some((x) => x.from === it.userId) && (
                    <DangerHint
                      text={it.messages.filter((x) => x.from === it.userId).map((x) => x.text).join("｜")}
                      scenario={post.scenario}
                    />
                  )}
                  <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1">
                    {["仲喺度", "等我幾分鐘", "你幾耐到？", "唔好意思，仲諗緊"].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => void act(aah.replyInterest(post.id, it.userId, t), "覆咗佢")}
                        className="shrink-0 h-10 px-3.5 rounded-full border-2 border-[#094E3C] text-[15px] font-bold"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <div className="text-[15px] font-bold text-center">
                    {group && (post.needCount ?? 1) > 1 ? "收咗可以先傾偈，齊人先約見面" : "揀咗之後，你同佢都撳確認先算約好"}
                  </div>
                  <div className="flex justify-between text-[15px] text-muted-foreground">
                    <button
                      onClick={() => {
                        if (sureNo !== it.userId) return setSureNo(it.userId);
                        void act(aah.declineInterest(post.id, it.userId), `已經話咗俾${it.name}知`);
                      }}
                      className="h-9 underline underline-offset-4"
                    >
                      {sureNo === it.userId ? "真係唔揀？再撳一下" : "唔揀佢"}
                    </button>
                    <button
                      onClick={() => setReportTarget({ userId: it.userId, name: it.name })}
                      aria-label={`舉報或封鎖 ${it.name}`}
                      className="h-9 inline-flex items-center gap-1.5"
                    >
                      <Flag className="w-4 h-4" /> 舉報
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <FairPriceNote post={post} who="seller" />

        {post.status === "open" && <PushPrompt reason="有人想要就通知你。" />}

        {post.status === "open" && (
          <div className="space-y-3">
            <Fold
              title={
                <span className="block truncate">
                  {rowTitle(post)}
                  {priceLabel(post) ? `・${priceLabel(post)}` : ""}
                </span>
              }
            >
              <SmallPrint post={post} />
              {post.scenario === "parking" && <ParkingHandover mall={mall} compact />}
            </Fold>
            {/* 唔得閒望住部機：開咗就自動俾第一個喺場、照原價嘅人 */}
            <label
              className="flex items-center justify-between gap-3 bg-card rounded-[20px] px-4 min-h-[60px] shadow-[var(--shadow-card)]"
              data-testid="auto-accept"
            >
              <span>
                <span className="block font-bold text-[17px]">自動配對</span>
                <span className="block text-[14px] text-muted-foreground">
                  第一個喺場嘅人就得，唔使揀
                </span>
              </span>
              <Switch
                checked={!!post.autoAccept}
                onCheckedChange={(on) =>
                  void act(aah.setAutoAccept(post.id, on), on ? "開咗自動配對" : "閂咗自動配對")
                }
              />
            </label>
            {pinEnabled && (
              <button
                onClick={() => setPinOpen(true)}
                className="w-full h-12 rounded-2xl border border-border bg-card font-bold inline-flex items-center justify-center gap-2"
              >
                <Pin className="w-4 h-4" /> {pinned ? "再置頂 15 分鐘" : "置頂 15 分鐘"}
              </button>
            )}
            <button
              onClick={() => {
                // 排隊飛收返會計每日上限，問多一句
                if (!askBack) return setAskBack(true);
                void act(aah.cancelPost(post.id), "收返咗");
              }}
              className="w-full h-11 text-[16px] text-destructive font-bold"
            >
              {askBack ? "真係收返？再撳一下" : "收返，唔放喇"}
            </button>
            {askBack && (
              <div className="text-[15px] text-center font-bold">
                唔會罰{pending.length ? `，會通知等緊嘅 ${pending.length} 個人` : ""}。
                {post.scenario === "dining" ? "不過今日可能唔可以再放；只係叫號快咗，撳上面「叫到幾號」改就得" : ""}
              </div>
            )}
            {mode === "local" && (
              <details className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-sm">
                <summary className="font-semibold text-amber-900">示範控制</summary>
                <div className="pt-3 space-y-2">
                  <button
                    onClick={() => aah.demoSomeoneInterested(post.id)}
                    className="w-full h-10 rounded-xl bg-white border border-amber-300 font-semibold"
                  >
                    模擬有人有興趣
                  </button>
                </div>
              </details>
            )}
          </div>
        )}
      </div>

      <PinSheet
        open={pinOpen}
        onClose={() => setPinOpen(false)}
        post={post}
        posts={posts}
        pinCredits={user.pinCredits}
        mallName={post.mallName}
        nearbyNames={mall ? nearbyMalls(malls, mall).map((m) => m.name) : []}
        nearbyAudience={
          mall ? nearbyMalls(malls, mall).reduce((s2, m) => s2 + demoAudience(m.id), 0) : 0
        }
        mallAudience={mall ? demoAudience(mall.id) : 0}
        now={now}
      />
    </AppLayout>
  );
}

function PinSheet({
  open,
  onClose,
  post,
  posts,
  pinCredits,
  mallName,
  nearbyNames,
  nearbyAudience,
  mallAudience,
  now,
}: {
  open: boolean;
  onClose: () => void;
  post: Post;
  posts: Post[];
  pinCredits: number;
  mallName: string;
  nearbyNames: string[];
  nearbyAudience: number;
  mallAudience: number;
  now: number;
}) {
  const s = SCENARIOS[post.scenario];
  const alreadyPinned = (post.pinnedUntil ?? 0) > now;
  const slotsUsed = pinnedCountInMall(posts, post.mallId, now) - (alreadyPinned ? 1 : 0);
  const full = slotsUsed >= MAX_PINNED_PER_MALL;
  const freeAt = nextPinFreeAt(posts, post.mallId, now);
  const leftMin = Math.floor((post.leaveAt - now) / 60000);
  const effective = Math.min(PIN_MINUTES, leftMin);
  const extra = s.pushNearby ? nearbyAudience : Math.round(mallAudience * 0.5);

  const mode = useAahMode();
  const [busy, setBusy] = useState(false);
  async function doPin(useCredit: boolean) {
    setBusy(true);
    try {
      await aah.pinPost(post.id, { useCredit, extraPushed: extra });
      toast.success(`已置頂 ${effective} 分鐘`, {
        description:
          s.pushNearby && nearbyNames.length
            ? `同時推送俾而家喺 ${mallName}、${nearbyNames.slice(0, 2).join("、")} 嘅人`
            : `同時推送俾而家喺 ${mallName} 嘅人`,
      });
      onClose();
    } catch (e) {
      toast.error(aahErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="置頂 15 分鐘">
      <div className="space-y-4 pb-2">
        <ul className="text-sm space-y-2">
          <li>📌 喺 feed 最頂顯示 15 分鐘，加「急」字標籤</li>
          <li>
            📣{" "}
            {s.pushNearby
              ? nearbyNames.length
                ? `推送俾而家喺 ${mallName} 同附近商場（${nearbyNames.slice(0, 3).join("、")}）、開咗通知嘅人`
                : `推送俾而家喺 ${mallName}、開咗通知嘅人（附近冇其他商場）`
              : `推送俾而家喺 ${mallName}、開咗通知嘅人（泊車單只喺本商場用得，所以唔推去其他商場）`}
          </li>
          <li>⏳ 配對成功、post 過期，或者你離開商場，置頂都會即刻結束</li>
        </ul>
        {leftMin < PIN_MINUTES && (
          <div className="text-xs bg-amber-50 text-amber-900 rounded-xl px-3 py-2">
            你 {fmtClock(post.leaveAt)} 走，置頂只會維持 {Math.max(0, leftMin)} 分鐘。
          </div>
        )}
        {full ? (
          <div className="text-sm bg-card rounded-xl p-3">
            置頂位已滿（最多 {MAX_PINNED_PER_MALL} 個），約{" "}
            {Math.max(1, Math.ceil((freeAt - now) / 60000))} 分鐘後有位。
          </div>
        ) : (
          <>
            {/* 免費期間唔使用積分次數，留返俾日後用 */}
            {!pinIsFree(mode) && pinCredits > 0 && (
              <button
                onClick={() => doPin(true)}
                className="w-full h-12 rounded-2xl bg-[#FDB801] text-[#10352A] font-black"
              >
                用 1 次積分置頂（你有 {pinCredits} 次）
              </button>
            )}
            <button
              disabled={busy}
              onClick={() => doPin(false)}
              className="w-full h-12 rounded-2xl bg-[#094E3C] text-white font-black disabled:opacity-50"
            >
              {pinIsFree(mode) ? "免費置頂 15 分鐘" : "置頂 15 分鐘"}
            </button>
            {pinIsFree(mode) && (
              <p className="text-xs text-muted-foreground text-center">
                現階段置頂免費，每人每日最多 3 次。
              </p>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
