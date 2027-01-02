import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, ChevronDown, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { AppLayout } from "@/components/AppLayout";
import { Chip, Section, DemoBadge } from "@/components/aah/ui";
import { RegisterSheet } from "@/components/aah/RegisterSheet";
import {
  aah,
  aahErrorText,
  getSettings,
  getRules,
  testLocationAllowed,
  useAahState,
  isBanned,
} from "@/lib/aah/store";
import {
  dailyLimitMessage,
  priceCheck,
  limitText,
  multipleWord,
  mallRateToday,
} from "@/lib/aah/rules";
import { logEvent } from "@/lib/aah/track";
import { ParkingHandover } from "@/components/aah/ParkingHandover";
import {
  checkReceiptDate,
  findOtherMallInText,
  findShopInText,
  shopInList,
  shopMatches,
  normShop,
  type MallShop,
  type ReceiptDateCheck,
} from "@/lib/aah/receipt";
import { useMallShops } from "@/lib/aah/shops";
import { clearGroupDraft, GroupForm, type GroupInput } from "@/components/aah/GroupForm";
import { HowFirst } from "@/components/aah/HowStory";
import type { AahMall } from "@/lib/aah/types";
import { useAahMalls, demoAudience } from "@/lib/aah/malls";
import { useCurrentMall, fmtClock, useNow } from "@/lib/aah/geo";
import {
  SCENARIOS,
  SCENARIO_LIST,
  GROUPBUY_DEALS,
  PAY_METHODS,
  authorRole,
  diningFlag,
  receiptCountNote,
  cleanMoneyInput,
  payLabel,
  stackRule,
} from "@/lib/aah/scenarios";
import { ScenarioTips } from "@/components/aah/ScenarioTips";
import { calcParkingHours } from "@/lib/parking-rules";
import {
  quoteParkingReceipt,
  quoteParkingWant,
  quoteOffer,
  mallDiningExtra,
  mallHasDiningRule,
  diningTierToday,
} from "@/lib/aah/pricing";
import { CAT_STYLE } from "@/lib/aah/theme";
import type { FieldDef } from "@/lib/aah/scenarios";
import { readAmountsFromImage, fmtAmount } from "@/lib/aah/ocr";
import { takePendingPhoto } from "@/lib/aah/pendingPhoto";
import { GIVE_CATS } from "@/lib/aah/copy";
import type { Direction, PayMethod, ScenarioId } from "@/lib/aah/types";
import { BottomBar } from "@/components/aah/BottomBar";
import { ClockArt, Fold, GiveArt, shortMall } from "@/components/aah/Tix";
import { cn } from "@/lib/utils";

/** 直接入去某個場景（例如「搵」唔到時「話人知你要泊車」），用最常見嘅預設，填少啲就發得 */
/** 快手掣淨係出呢個商場真係有嘅舖；名單冇資料就照出 */
const ownShops = (list: string[], shops: MallShop[]) => {
  const ok = list.filter((n) => shopInList(n, shops));
  return ok.length ? ok : shops.slice(0, 5).map((x) => x.name);
};

export type QuickKind = "receipt" | "want" | "dining" | "offer" | "offerwant" | "groupbuy";
type Draft = {
  quick: QuickKind;
  at: number;
  fields: Record<string, string>;
  shop: string;
  price: string;
  free: boolean;
  pay: PayMethod[];
  remark: string;
  leaveMode: number | "custom";
  customTime: string;
};
/** 記住未放出去嗰張（淨係喺記憶體） */
let draft: Draft | null = null;
const QUICK_KINDS: QuickKind[] = ["receipt", "want", "dining", "offer", "offerwant", "groupbuy"];
const QUICK_SETUP: Record<QuickKind, { scenario: ScenarioId; direction: Direction }> = {
  receipt: { scenario: "parking", direction: "have" },
  want: { scenario: "parking", direction: "want" },
  dining: { scenario: "dining", direction: "have" },
  offer: { scenario: "offer", direction: "have" },
  offerwant: { scenario: "offer", direction: "want" },
  groupbuy: { scenario: "groupbuy", direction: "join" },
};

export const Route = createFileRoute("/post/new")({
  head: () => ({ meta: [{ title: "放出去 · 啱啱好" }] }),
  validateSearch: (s: Record<string, unknown>): { quick?: QuickKind } =>
    QUICK_KINDS.includes(s.quick as QuickKind) ? { quick: s.quick as QuickKind } : {},
  component: NewPost,
});

const MIN = 60000;
/** 「更多設定」入面嘅欄位（有預設，唔改都得） */
const MORE_KEYS = new Set(["receiptCount", "receiptType", "receiptCategory", "calling", "note"]);
/** 類別色（深少少，白字睇得清） */
const REMARK_MAX = 80;
const REMARK_PLACEHOLDER: Record<ScenarioId, string> = {
  parking: "例如：一張餐廳單加一張超市單",
  dining: "例如：卡位，叫號前 5 分鐘喺門口等",
  offer: "例如：只限指定貨品，今晚 10 點到期",
  groupbuy: "例如：滿 $500 減 $100，想搵人夾 $250",
};

function NewPost() {
  const navigate = useNavigate();
  const { user, posts } = useAahState();
  const { malls } = useAahMalls();
  const current = useCurrentMall(malls);
  const now = useNow(30000);
  const mall = current.mall;

  const [scenario, setScenario] = useState<ScenarioId | null>(null);
  const [direction, setDirection] = useState<Direction>("have");
  const [shop, setShop] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [remark, setRemark] = useState("");
  const [price, setPrice] = useState<string>("");
  const [free, setFree] = useState(false);
  const [pay, setPay] = useState<PayMethod[]>(user.defaultPayMethods);
  const [leaveMode, setLeaveMode] = useState<number | "custom">(30);
  const [customTime, setCustomTime] = useState("");
  const [autoAccept, setAutoAccept] = useState(false);
  const [acceptEnRoute, setAcceptEnRoute] = useState(false);
  const [needCount, setNeedCount] = useState(1);
  const [regOpen, setRegOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrNote, setOcrNote] = useState("");
  /** 張相讀到嘅幾個金額，俾用戶撳嚟揀 */
  const [ocrOptions, setOcrOptions] = useState<number[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const published = useRef(false);
  const snap = useRef<Omit<Draft, "at" | "quick"> | null>(null);
  snap.current = { fields, shop, price, free, pay, remark, leaveMode, customTime };

  const s = scenario ? SCENARIOS[scenario] : null;
  // 商場舖頭名單（冇名單就唔判斷）；影單據讀到嘅日期同舖名
  const shops = useMallShops(mall);
  const [receiptCheck, setReceiptCheck] = useState<{
    date: ReceiptDateCheck;
    shop: MallShop | null;
    otherMall: AahMall | null;
  } | null>(null);
  /** 幾張單加埋計（例如餐廳 $195 + 便利店 $9）：第二張開始先用；null = 淨係一張 */
  type ReceiptPart = { amount: string; date: ReceiptDateCheck | null; shop: MallShop | null };
  const [parts, setParts] = useState<ReceiptPart[] | null>(null);
  const addFileRef = useRef<HTMLInputElement>(null);
  const diningExtra = mallDiningExtra(mall);
  const hasDiningRule = mallHasDiningRule(mall);
  const diningTier = diningTierToday(mall, now);
  const fieldShown = (f: FieldDef) =>
    (!f.onlyFor || f.onlyFor.includes(direction)) && (!f.onlyIfDiningRule || hasDiningRule);

  /** 最常見嘅選擇做預設（用戶睇到、可以改），慳返幾下撳 */
  function defaultFields(id: ScenarioId, dir: Direction): Record<string, string> {
    if (id === "groupbuy") return { deal: GROUPBUY_DEALS[1] };
    if (id === "parking" && dir === "have") return { receiptCount: "1 張", receiptType: "紙單" };
    if (id === "parking" && dir === "want") return { hours: "2" };
    if (id === "dining") return { partySize: "2" };
    return {};
  }

  function pickScenario(id: ScenarioId, dir: Direction = SCENARIOS[id].directions[0]) {
    setScenario(id);
    setDirection(dir);
    setFields(defaultFields(id, dir));
    setRemark("");
    setShop(id === "parking" ? "停車場" : "");
    setPrice("");
    setFree(false);
    setOcrNote("");
    setOcrOptions([]);
  }

  // 由首頁快捷掣入嚟：直接揀好場景；「影收據」就即刻讀張相
  const { quick } = Route.useSearch();
  const quickDone = useRef(false);
  useEffect(() => {
    if (!quick || quickDone.current) return;
    quickDone.current = true;
    const q = QUICK_SETUP[quick];
    pickScenario(q.scenario, q.direction);
    // 填到一半走開咗（例如睇私隱政策）：返嚟照用返填咗嘅嘢
    if (draft && draft.quick === quick && Date.now() - draft.at < 10 * MIN) {
      setFields(draft.fields);
      setShop(draft.shop);
      setPrice(draft.price);
      setFree(draft.free);
      setPay(draft.pay);
      setRemark(draft.remark);
      setLeaveMode(draft.leaveMode);
      setCustomTime(draft.customTime);
    }
    draft = null;
    if (quick === "receipt") {
      const photo = takePendingPhoto();
      if (photo) void onPhoto(photo, "receiptAmount");
    }
  }, [quick]); // eslint-disable-line react-hooks/exhaustive-deps

  // 幾張單：總數 = 每張加埋；張數跟住改；其中一張係食肆單就當有食肆單
  useEffect(() => {
    if (!parts) return;
    const total = parts.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const n = parts.length;
    setFields((x) => ({
      ...x,
      receiptAmount: total ? fmtAmount(Math.round(total * 10) / 10) : "",
      receiptCount: n >= 3 ? "3 張或以上" : n === 2 ? "2 張" : "1 張",
      ...(hasDiningRule && parts.some((r) => r.shop?.category === "dining")
        ? { receiptCategory: "有食肆單" }
        : {}),
    }));
  }, [parts, hasDiningRule]);

  // 商場有食肆單規則：預設「冇食肆單」（保守計鐘），計數卡會提你有食肆單可以換多啲
  useEffect(() => {
    if (
      scenario === "parking" &&
      direction === "have" &&
      hasDiningRule &&
      !fields.receiptCategory
    ) {
      setFields((x) => (x.receiptCategory ? x : { ...x, receiptCategory: "冇食肆單" }));
    }
  }, [scenario, direction, hasDiningRule, fields.receiptCategory]);

  const leaveAt = useMemo(() => {
    // 張券今日到期：最遲 23:59 落架
    const dayEnd = fields.today === "1" ? (Math.floor((now + 8 * 3600_000) / 86400_000) + 1) * 86400_000 - 8 * 3600_000 - MIN : Infinity;
    if (leaveMode !== "custom") return Math.min(now + leaveMode * MIN, dayEnd);
    const m = customTime.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    // 用香港時間計今日嗰個鐘數
    const hkNow = new Date(now + 8 * 3600 * 1000);
    const target =
      Date.UTC(
        hkNow.getUTCFullYear(),
        hkNow.getUTCMonth(),
        hkNow.getUTCDate(),
        Number(m[1]),
        Number(m[2]),
      ) -
      8 * 3600 * 1000;
    return target > now ? target : null;
  }, [leaveMode, customTime, now, fields.today]);

  // 計數同建議價：
  // - 計數（換幾多個鐘、慳幾多）即刻顯示喺用戶輸入嗰格下面（field）
  // - 建議價（慳到嘅一半）顯示喺價錢格下面，只係提示，唔會幫用戶填
  type Suggestion = {
    field: string;
    headline: string | null;
    saving: number | null;
    detail: string | null;
    warn?: boolean;
    max: number | null;
    basis: string | null;
    hours: number;
    /** 碎單：自己一張唔夠今日門檻，要加埋其他單 */
    fragment?: { shortBy: number; minSpend: number; minHours: number; share: number };
    /** 放唔到嘅原因（例如商場唔准夾單） */
    blocked?: string;
  };
  const suggestion = useMemo((): Suggestion | null => {
    if (!s || !mall) return null;
    if (s.id === "parking" && direction === "have") {
      const amt = Number(fields.receiptAmount);
      if (!amt) return null;
      const dining = diningFlag(fields);
      const q = quoteParkingReceipt(mall, amt, now, { dining });
      if (q.belowThreshold && q.minThreshold) {
        // 碎單：睇商場准唔准幾張單加埋計
        const rule = stackRule(mall.stacking);
        const base = {
          field: "receiptAmount",
          saving: null,
          warn: true,
          max: null,
          basis: null,
          hours: 0,
        };
        if (rule.max === 1)
          return {
            ...base,
            headline: "呢張單換唔到泊車，放唔到",
            detail: `${mall.name}唔准幾張單加埋計，今日（${q.dayLabel}）要一張單滿 $${q.minThreshold} 先換到。呢張單放上去冇人用得到。`,
            blocked: `${mall.name}唔准夾單，呢張單自己換唔到泊車`,
          };
        if (rule.minEach && amt < rule.minEach)
          return {
            ...base,
            headline: "呢張單太細，放唔到",
            detail: `${mall.name}每張單最少 $${rule.minEach} 先計得，呢張單 $${amt}。`,
            blocked: `${mall.name}每張單最少 $${rule.minEach} 先計得`,
          };
        const minHours = calcParkingHours(q.cond, q.minThreshold, { dining }).hours || 1;
        const shortBy = Math.ceil(q.minThreshold - amt);
        // 參考價按佔門檻幾多計（例如 $407 / $500 × 1 個鐘）
        const share = Math.round(((minHours * amt) / q.minThreshold) * 10) / 10;
        return {
          ...base,
          headline: `未夠數：仲差 $${shortBy} 先夠 $${q.minThreshold}，換到 ${minHours} 個鐘`,
          detail: `${mall.name}今日（${q.dayLabel}）要消費滿 $${q.minThreshold} 先換到。要嘅人要有其他今日嘅單加埋先夠數（${
            rule.known
              ? `商場准最多 ${rule.max} 張唔同舖嘅單加埋計`
              : "商場收唔收幾張單加埋計，要嘅人最好先問商場"
          }）。會標明「未夠數」。`,
          fragment: { shortBy, minSpend: q.minThreshold, minHours, share },
        };
      }
      // 商場今日冇換泊車資料（例如假日條件「待確認」）：唔好寫「可以換 0 個鐘」
      if (q.hours <= 0)
        return {
          field: "receiptAmount",
          headline: "未有今日換泊車資料",
          saving: null,
          warn: true,
          detail: `放之前問清楚${mall.name}今日（${q.dayLabel}）換唔換到。`,
          max: null,
          basis: null,
          hours: 0,
        };
      const detail = [
        q.rate != null
          ? `按今日（${q.dayLabel}）時租 $${q.rate}`
          : `按今日（${q.dayLabel}）規則；呢個商場未有時租資料`,
        q.extraApplied ? `已計食肆單額外 ${q.extraApplied} 個鐘` : null,
        q.discRate != null ? `換到嘅鐘數每個鐘仲要俾停車場 $${q.discRate}（共 $${q.copay}）` : null,
        !dining && q.hoursIfDining > q.hours
          ? `如果入面有食肆單，可以換到 ${q.hoursIfDining} 個鐘`
          : null,
      ]
        .filter(Boolean)
        .join("；");
      return {
        field: "receiptAmount",
        headline: `可以換 ${q.hours} 個鐘`,
        saving: q.saving,
        detail: `${detail}。`,
        max: q.suggestMax,
        basis: q.saving != null ? `慳到 $${q.saving} 嘅一半` : null,
        hours: q.hours,
      };
    }
    if (s.id === "parking" && direction === "want") {
      const h = Number(fields.hours);
      if (!h) return null;
      const q = quoteParkingWant(mall, h, now);
      if (q.fee == null) return null;
      return {
        field: "hours",
        headline: `用單據泊 ${h} 個鐘`,
        saving: q.fee,
        detail:
          q.discRate != null && q.full != null
            ? `按今日（${q.dayLabel}）正價 $${q.full}；用單據換咗之後每個鐘仲要俾 $${q.discRate}（共 $${q.copay}）。`
            : `按今日（${q.dayLabel}）時租 $${q.rate}。`,
        max: q.suggestMax,
        basis: `慳到 $${q.fee} 嘅一半`,
        hours: h,
      };
    }
    if (s.id === "offer" && direction === "have" && Number(fields.faceValue)) {
      return {
        field: "faceValue",
        headline: null,
        saving: null,
        detail: null,
        max: quoteOffer(Number(fields.faceValue)).suggestMax,
        basis: `面值 $${fields.faceValue} 嘅一半`,
        hours: 0,
      };
    }
    return null;
  }, [s, mall, direction, fields, now]);

  const priceNum = free ? 0 : price === "" ? null : Number(price);

  // 唔支持炒飛：泊車單參考價 = 商場時租 × 比例 × 鐘數（餐廳排隊飛冇參考價）
  const rules = getRules();
  const mallRate = mallRateToday(mall, now);
  const unitsFor = {
    hours: suggestion?.fragment ? suggestion.fragment.share : (suggestion?.hours ?? fields.hours),
    rate: mallRate,
  };
  const fragBlocked = !!suggestion?.blocked;
  const noRate = scenario === "parking" && direction === "have" && !!mall && mallRate == null;
  const refInfo = scenario
    ? priceCheck({ scenario, direction, price: 0, ...unitsFor }, rules)
    : null;

  // 價錢一定要自己揀：自動跳價令人以為自己揀咗（第二轉試玩有三個人中招）
  const effPrice = priceNum;
  const pcRaw = scenario
    ? priceCheck({ scenario, direction, price: effPrice, ...unitsFor }, rules)
    : null;
  // 碎單：唔好寫「0.8 個鐘」，講清楚係按佔門檻幾多計
  const frag = suggestion?.fragment;
  const pc =
    pcRaw && frag
      ? {
          ...pcRaw,
          basis: `按你張單佔 $${frag.minSpend} 嘅比例、換 ${frag.minHours} 個鐘計`,
        }
      : pcRaw;
  // 現金券有面值：收費唔可以高過面值（反炒賣；折扣券冇面值就唔限）
  const faceCap =
    s?.id === "offer" && direction === "have" && Number(fields.faceValue) > 0
      ? Number(fields.faceValue)
      : null;
  const overFace = faceCap != null && effPrice != null && effPrice > faceCap;
  const priceBlocked = pc?.level === "blocked" || overFace;

  // 每日上限：一入嚟就講，唔使填完先知
  // 影單據讀到日期唔係今日：唔俾放（商場一般只收即日單據）；要再影過先解除
  // 用家話「張單係今日，係讀錯咗」：照放，但唔會標「今日單據（影相讀到）」
  const [dateOverride, setDateOverride] = useState(false);
  const anyOtherDate =
    receiptCheck?.date.status === "other" || !!parts?.some((r) => r.date?.status === "other");
  const receiptBlocked =
    scenario === "parking" && direction === "have" && anyOtherDate && !dateOverride;
  const limitMsg =
    scenario && user.registered
      ? dailyLimitMessage(
          posts,
          user.id,
          { scenario, direction, mallId: mall?.id, mallName: mall?.name, shop },
          rules,
          now,
        )
      : null;

  // 用法紀錄（每週問題報告用）：開始放、放到一半走咗、撞到上限、價錢太高
  const draftRef = useRef<{ scenario: ScenarioId | null; direction: Direction }>({
    scenario: null,
    direction: "have",
  });
  draftRef.current = { scenario, direction };
  useEffect(() => {
    if (scenario) logEvent("post_start", { scenario, direction });
  }, [scenario]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      const d = draftRef.current;
      if (quick && snap.current && !published.current) draft = { ...snap.current, quick, at: Date.now() };
      if (d.scenario && !published.current)
        logEvent("post_abandon", { scenario: d.scenario, direction: d.direction });
    },
    [],
  );
  useEffect(() => {
    if (limitMsg && scenario) logEvent("limit_hit", { scenario });
  }, [!!limitMsg]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pc && pc.level !== "ok" && scenario)
      logEvent(pc.level === "blocked" ? "price_blocked" : "price_warned", {
        scenario,
        price: effPrice ?? 0,
        ref: pc.ref,
      });
  }, [pc?.level]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 自己冇揀收款方式就用現金（掣上面會寫） */
  const effPay: PayMethod[] = pay.length ? pay : ["cash"];

  const missing = useMemo(() => {
    if (!s) return "揀一個場景";
    if (s.shopLabel && !shop.trim()) return "填舖頭";
    for (const f of s.fields) {
      if (!fieldShown(f)) continue;
      const v = String(fields[f.key] ?? "").trim();
      if (f.required && !v) return `${f.type === "choice" ? "揀" : "填"}「${f.label}」`;
      if (f.type === "number" && v && !(Number(v) > 0)) return `填啱「${f.label}」`;
    }
    if (s.hasPrice && effPrice == null)
      return s.id === "dining" ? "填多謝金（可以揀免費）" : "填價錢（可以揀免費）";
    if (s.hasPrice && priceNum != null && priceNum > 0 && pay.length === 0) return "揀收款方式";
    if (!leaveAt) return "揀時間";
    return null;
  }, [s, shop, fields, direction, priceNum, effPrice, pay, leaveAt, hasDiningRule]);

  /** 夾單：由一步一步嗰張表交過嚟；未登記就登記完自動放 */
  const groupRef = useRef<GroupInput | null>(null);
  async function submitGroup(g: GroupInput) {
    groupRef.current = g;
    const me = aah.get().user;
    if (isBanned(me)) {
      toast.error("你暫停緊配對，暫時唔可以出 post", { description: "可以喺「我的」申訴" });
      return;
    }
    if (!me.registered) {
      setRegOpen(true);
      return;
    }
    if (!mall || (!current.verified && !testLocationAllowed())) {
      toast.error("去到商場先放得", { description: "對方會嚟搵你見面，所以要 GPS 確認你喺商場" });
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      const post = await aah.createPost(
        {
          scenario: "groupbuy",
          direction: "join",
          mallId: mall.id,
          mallName: mall.name,
          shop: g.shop,
          fields: g.fields,
          price: null,
          payMethods: [],
          leaveAt: g.leaveAt,
          verifiedOnSite: current.verified,
          pushedCount: Math.round(demoAudience(mall.id) * (user.notifyCats.length / 4 || 1)),
          autoAccept: false,
          acceptEnRoute: false,
          needCount: g.needCount,
        },
        { mallRate },
      );
      published.current = true;
      clearGroupDraft();
      logEvent("post_done", { scenario: "groupbuy", direction: "join" });
      navigate({ to: "/post/$postId", params: { postId: post.id }, replace: true });
    } catch (e) {
      toast.error(aahErrorText(e));
    } finally {
      setSubmitting(false);
    }
  }

  async function submit() {
    if (!s || !scenario || missing || !leaveAt || submitting) return;
    const me = aah.get().user;
    if (isBanned(me)) {
      toast.error("你暫停緊配對，暫時唔可以出 post", { description: "可以喺「我的」申訴" });
      return;
    }
    if (!me.registered) {
      setRegOpen(true);
      return;
    }
    if (!mall || (!current.verified && !testLocationAllowed())) {
      toast.error("去到商場先放得", {
        description: "對方會即刻嚟搵你見面交收，所以要 GPS 確認你喺商場",
      });
      return;
    }
    if (limitMsg) {
      toast.error(limitMsg);
      return;
    }
    if (suggestion?.blocked) {
      toast.error(suggestion.blocked);
      return;
    }
    if (receiptBlocked) {
      toast.error("張單唔係今日，放唔到", {
        description: "商場一般只收即日單據。讀錯咗就再影清楚啲。",
      });
      return;
    }
    if (overFace) {
      toast.error(`收費唔可以高過張券面值 $${faceCap}`);
      return;
    }
    if (priceBlocked && pc) {
      toast.error(limitText.priceTooHigh(pc.cap, rules.priceBlockMultiple));
      return;
    }
    const f: Record<string, string | number> = {};
    for (const def of s.fields) {
      if (!fieldShown(def)) continue;
      const v = fields[def.key];
      if (v == null || v === "") continue;
      f[def.key] = def.type === "number" ? Number(v) : v.trim();
    }
    if (scenario === "offer" && fields.today) f.today = fields.today;
    if (scenario === "parking" && direction === "have" && suggestion?.hours)
      f.hours = suggestion.hours;
    if (scenario === "parking" && direction === "have" && suggestion?.fragment) {
      f.fragment = 1;
      f.shortBy = suggestion.fragment.shortBy;
      f.minSpend = suggestion.fragment.minSpend;
      f.minHours = suggestion.fragment.minHours;
    }
    if (scenario === "parking" && direction === "have" && receiptCheck) {
      const allToday = !parts || parts.every((r) => r.date?.status === "today");
      if (receiptCheck.date.status === "today" && allToday) f.receiptDate = receiptCheck.date.iso;
      if (receiptCheck.shop && !parts) f.receiptShop = receiptCheck.shop.name;
    }
    if (scenario === "parking" && direction === "have" && parts) {
      // 幾張單：俾要嘅人睇清楚係邊幾張、每張幾多
      f.receiptSplit = parts.map((r) => `${r.shop?.name ?? "單"} $${r.amount || "?"}`).join(" + ");
    }
    if (remark.trim()) f.remark = remark.trim();

    setSubmitting(true);
    try {
      const post = await aah.createPost(
        {
          scenario,
          direction,
          mallId: mall.id,
          mallName: mall.name,
          shop: shop.trim() || "停車場",
          fields: f,
          price: s.hasPrice ? effPrice : null,
          payMethods: s.hasPrice && effPrice && effPrice > 0 ? effPay : [],
          leaveAt,
          verifiedOnSite: current.verified,
          pushedCount: Math.round(demoAudience(mall.id) * (user.notifyCats.length / 4 || 1)),
          autoAccept,
          acceptEnRoute: scenario !== "groupbuy" && acceptEnRoute,
          needCount: scenario === "groupbuy" ? needCount : undefined,
        },
        { mallRate },
      );
      published.current = true;
      logEvent("post_done", { scenario, direction });
      navigate({ to: "/post/$postId", params: { postId: post.id }, replace: true });
    } catch (e) {
      toast.error(aahErrorText(e));
    } finally {
      setSubmitting(false);
    }
  }

  /** 加多張單：讀第二張（或者第三張），同之前嘅加埋計 */
  async function onAddPhoto(file: File | undefined) {
    if (!file) return;
    setOcrBusy(true);
    setOcrNote("");
    try {
      const { best, text } = await readAmountsFromImage(file);
      const date = checkReceiptDate(text ?? "");
      const shopHit = findShopInText(text ?? "", shops);
      const first: ReceiptPart = {
        amount: fields.receiptAmount ?? "",
        date: receiptCheck?.date ?? null,
        shop: receiptCheck?.shop ?? null,
      };
      setParts((cur) => [
        ...(cur ?? [first]),
        { amount: best != null ? fmtAmount(best) : "", date, shop: shopHit },
      ]);
      setOcrOptions([]);
      setOcrNote(
        best != null
          ? `第二張讀到 $${fmtAmount(best)}，已經加埋。唔啱可以喺下面改。`
          : "讀唔到呢張嘅金額，喺下面自己填。",
      );
      if (date.status === "other")
        logEvent("limit_hit", { scenario: "parking", reason: "receipt_date" });
    } catch {
      setOcrNote("讀唔到張相，喺下面自己填呢張嘅金額。");
      setParts((cur) => [
        ...(cur ?? [
          {
            amount: fields.receiptAmount ?? "",
            date: receiptCheck?.date ?? null,
            shop: receiptCheck?.shop ?? null,
          },
        ]),
        { amount: "", date: null, shop: null },
      ]);
    } finally {
      setOcrBusy(false);
    }
  }

  function removePart(i: number) {
    setParts((cur) => {
      if (!cur) return cur;
      const next = cur.filter((_, k) => k !== i);
      if (next.length > 1) return next;
      // 得返一張：變返普通模式
      const only = next[0];
      setFields((x) => ({ ...x, receiptAmount: only?.amount ?? "", receiptCount: "1 張" }));
      setReceiptCheck(only?.date ? { date: only.date, shop: only.shop, otherMall: null } : null);
      return null;
    });
  }

  async function onPhoto(file: File | undefined, keyOverride?: string) {
    if (!file) return;
    const key = keyOverride ?? (scenario === "offer" ? "faceValue" : "receiptAmount");
    const isReceipt = key === "receiptAmount";
    setOcrBusy(true);
    setOcrNote("");
    setOcrOptions([]);
    if (isReceipt) {
      setReceiptCheck(null);
      setParts(null);
    }
    try {
      const { best, options, text } = await readAmountsFromImage(file);
      if (isReceipt) {
        // 單據日期要係今日；舖頭睇吓係咪呢個商場（淨係提醒）
        const date = checkReceiptDate(text ?? "");
        const shop = findShopInText(text ?? "", shops);
        const otherMall = shop ? null : findOtherMallInText(text ?? "", malls, mall);
        setReceiptCheck({ date, shop, otherMall });
        setDateOverride(false);
        if (shop?.category === "dining" && hasDiningRule)
          setFields((x) => (x.receiptCategory ? x : { ...x, receiptCategory: "有食肆單" }));
        if (date.status === "other")
          logEvent("limit_hit", { scenario: "parking", reason: "receipt_date" });
      }
      if (best != null) {
        setFields((x) => ({ ...x, [key]: fmtAmount(best) }));
        setOcrOptions(options);
        setOcrNote(
          options.length > 1
            ? `讀到 $${fmtAmount(best)}。唔啱就撳下面另一個金額，或者自己改（填實際俾咗嘅總數）。`
            : `讀到 $${fmtAmount(best)}，唔啱可以自己改。`,
        );
      } else {
        setOcrNote("讀唔到金額，請自己填。");
      }
    } catch {
      setOcrNote("讀唔到張相，請自己填。");
    } finally {
      setOcrBusy(false);
    }
  }

  /** 價錢快捷：建議價同半價（或者最常見嘅細額） */
  const quickPrices = (() => {
    const max = suggestion?.max && suggestion.max > 0 ? suggestion.max : null;
    const ref = refInfo?.ref && refInfo.ref > 0 ? Math.round(refInfo.ref) : null;
    const top = max != null && ref != null ? Math.min(max, ref) : (max ?? ref ?? 20);
    const half = Math.round(top / 2);
    return half >= 1 && half !== top ? [half, top] : [top];
  })();
  const customOn = !free && price !== "" && !quickPrices.includes(Number(price));
  const overSuggest = suggestion?.max != null && priceNum != null && priceNum > suggestion.max;
  const timeWord = scenario === "dining" ? "叫號" : "走";

  const submitLabel = submitting
    ? "發佈緊…"
    : limitMsg
      ? "今日已經放夠，聽日再嚟"
      : receiptBlocked
        ? "張單唔係今日，放唔到"
        : fragBlocked
          ? "呢張單換唔到泊車，放唔到"
          : overFace
            ? `唔可以高過面值 $${faceCap}`
            : priceBlocked && pc
              ? `價錢太高：最多 $${pc.cap}`
              : missing
                ? `仲要${missing}`
                : s?.hasPrice && direction === "have" && priceNum != null
                    ? priceNum > 0
                      ? `以 $${priceNum} 放出去`
                      : "免費放出去"
                    : "放出去";

  // 「更多設定」入面揀咗咩：收埋都睇到
  const moreSummary = useMemo(() => {
    if (!s) return "";
    const parts: string[] = [];
    if (s.id === "parking" && direction === "have")
      parts.push(`${fields.receiptCount ?? "1 張"}${fields.receiptType ?? ""}`);
    if (s.id === "groupbuy") parts.push(`搵 ${needCount} 個人`);
    if (s.hasPrice && effPrice && effPrice > 0) parts.push(payLabel(effPay));
    if (s.id !== "groupbuy") parts.push(acceptEnRoute ? "未到嘅都接" : "只限喺場嘅人");
    if (autoAccept) parts.push("自動配對");
    return parts.join("・");
  }, [s, direction, fields, needCount, effPrice, effPay, acceptEnRoute, autoAccept]);

  const clockMode = s?.id === "parking" && direction === "have";
  const essentialField = (f: FieldDef) => !MORE_KEYS.has(f.key);
  const shownFields = s
    ? s.fields.filter((f) => fieldShown(f) && !(s.id === "groupbuy" && f.key === "deal"))
    : [];

  function renderField(f: FieldDef) {
    return (
      <Section
        key={f.key}
        title={f.label}
        hint={
          f.key === "receiptAmount"
            ? parts
              ? `${parts.length} 張單加埋`
              : undefined
            : f.key === "receiptCategory" && diningExtra
              ? `有食肆單，多換 ${diningExtra} 個鐘`
              : f.key === "receiptCategory" && diningTier
                ? `滿 $${diningTier.threshold} 要有食肆單先換到 ${diningTier.hours} 個鐘`
                : undefined
        }
      >
        {f.type === "choice" ? (
          <>
            <div className="flex flex-wrap gap-2">
              {(f.options ?? []).map((o) => (
                <Chip
                  key={o}
                  active={fields[f.key] === o}
                  onClick={() => setFields({ ...fields, [f.key]: o })}
                >
                  {o}
                </Chip>
              ))}
            </div>
            {f.key === "receiptCount" &&
              receiptCountNote(fields.receiptCount, "giver", mall?.stacking) && (
                <div className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900 border border-amber-200">
                  {receiptCountNote(fields.receiptCount, "giver", mall?.stacking)}
                </div>
              )}
          </>
        ) : (
          <div className="flex gap-2.5">
            <div
              className={cn(
                "flex-1 min-w-0 flex items-center gap-2 px-4 bg-card",
                f.key === "receiptAmount"
                  ? "h-16 rounded-[20px] text-[26px] font-black"
                  : "h-14 rounded-[18px] text-[18px] font-bold",
              )}
            >
              {f.key === "receiptAmount" && <span>$</span>}
              <input
                inputMode={f.type === "number" ? (f.decimal ? "decimal" : "numeric") : "text"}
                value={fields[f.key] ?? ""}
                onChange={(e) =>
                  setFields({
                    ...fields,
                    [f.key]:
                      f.type !== "number"
                        ? e.target.value.slice(0, 40)
                        : f.decimal
                          ? cleanMoneyInput(e.target.value)
                          : e.target.value.replace(/[^\d]/g, "").slice(0, 6),
                  })
                }
                placeholder={f.placeholder}
                aria-label={f.label}
                readOnly={f.key === "receiptAmount" && !!parts}
                className="flex-1 min-w-0 w-full bg-transparent outline-none placeholder:text-[17px] placeholder:font-medium"
              />
              {f.suffix && f.key !== "receiptAmount" && (
                <span className="text-[16px] text-muted-foreground">{f.suffix}</span>
              )}
            </div>
            {f.key === "receiptAmount" && direction === "have" && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={ocrBusy}
                data-testid="snap-receipt"
                className="w-[112px] h-16 shrink-0 rounded-[20px] bg-[#CFE6DA] text-[17px] font-black inline-flex items-center justify-center gap-2"
              >
                {ocrBusy ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <Camera className="w-6 h-6" strokeWidth={2.6} />
                )}
                {ocrBusy ? "讀緊" : "影單"}
              </button>
            )}
          </div>
        )}
        {suggestion?.field === f.key && suggestion.headline && !clockMode && (
          <div
            data-testid="calc-card"
            className={cn(
              "rounded-xl px-3 py-2.5 border",
              suggestion.warn
                ? "bg-amber-50 text-amber-900 border-amber-200"
                : "bg-[#E3F5EC] text-[#0B5C43] border-[#c5e8d5]",
            )}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-bold text-sm">{suggestion.headline}</span>
              {suggestion.saving != null && suggestion.saving > 0 && (
                <span className="font-black text-lg leading-none whitespace-nowrap">
                  慳 ${suggestion.saving}
                </span>
              )}
            </div>
            {suggestion.detail && (
              <div className="text-xs mt-1 leading-relaxed opacity-90">{suggestion.detail}</div>
            )}
            {mall?.source === "sample" && (
              <div className="mt-1">
                <DemoBadge />
              </div>
            )}
          </div>
        )}
      </Section>
    );
  }

  const wantMode = direction === "want";
  const catName = s
    ? wantMode
      ? `我要${s.id === "parking" ? "泊車" : "優惠券"}`
      : GIVE_CATS[s.id].name
    : "";

  return (
    <AppLayout hideNav>
      <header className="sticky top-0 z-30 bg-background px-3.5 pb-2 pt-[max(0.9rem,env(safe-area-inset-top))] flex items-center gap-3">
        <button
          onClick={() =>
            scenario && !quick
              ? setScenario(null)
              : // 由「放」入嚟就返「放」，唔好彈去「搵」
                window.history.length > 1
                ? window.history.back()
                : navigate({ to: "/give" })
          }
          aria-label="返回"
          className="w-[46px] h-[46px] shrink-0 grid place-items-center rounded-full bg-card"
        >
          <ArrowLeft className="w-6 h-6" strokeWidth={2.8} />
        </button>
        <div>
          <div className="font-black text-[22px] leading-tight">
            {!s
              ? "放咩出去？"
              : wantMode
                ? catName
                : s.id === "groupbuy"
                  ? "搵人夾單"
                  : `放${CAT_STYLE[s.id].short}`}
          </div>
          {(!mall || current.test) && (
            <div className="text-[14px] text-muted-foreground">
              {mall ? `測試位置：${shortMall(mall.name)}` : "去到商場先放得"}
            </div>
          )}
        </div>
      </header>

      {scenario && direction !== "want" && <HowFirst key={scenario} id={scenario} role="give" />}
      {scenario === "groupbuy" && (
        <GroupForm mallName={mall?.name} shops={shops} now={now} busy={submitting} onSubmit={(g) => void submitGroup(g)} />
      )}
      <div className={scenario === "groupbuy" ? "hidden" : "px-4 pt-4 pb-4 space-y-6"}>
        {!scenario ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {SCENARIO_LIST.map((id) => (
                <button
                  key={id}
                  onClick={() => pickScenario(id)}
                  className="h-[200px] rounded-[28px] bg-card flex flex-col items-center justify-center gap-3 text-[20px] font-black"
                >
                  {id === "offer" || id === "parking" ? (
                    <span className="rounded-2xl bg-[#CFE6DA] p-1">{GiveArt[id]}</span>
                  ) : (
                    GiveArt[id]
                  )}
                  {GIVE_CATS[id].name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          s && (
            <>
              {clockMode && (
                <div
                  className="rounded-[26px] bg-[#094E3C] text-white px-5 py-5 text-center"
                  data-testid="calc-card"
                >
                  <div className="flex justify-center gap-2.5 flex-wrap">
                    {Array.from(
                      { length: Math.max(3, Math.min(6, Math.ceil(suggestion?.hours ?? 0))) },
                      (_, i) => (
                        <ClockArt key={i} size={54} on={i < (suggestion?.hours ?? 0)} />
                      ),
                    )}
                  </div>
                  <div className="text-[24px] font-black mt-3 leading-tight">
                    {!suggestion
                      ? "張單換到幾多鐘？"
                      : suggestion.hours
                        ? `換到 ${suggestion.hours} 個鐘`
                        : suggestion.fragment
                          ? `仲差 $${suggestion.fragment.shortBy} 先換到`
                          : suggestion.headline}
                  </div>
                  {suggestion && (suggestion.saving || suggestion.warn) ? (
                    <div className="text-[15px] text-[#CFE3DA] mt-1">
                      {suggestion.warn
                        ? suggestion.fragment
                          ? "照放得，要對方加埋自己張單"
                          : suggestion.detail
                        : `值 $${suggestion.saving} 泊車費`}
                    </div>
                  ) : null}
                  {suggestion && hasDiningRule && (
                    <button
                      type="button"
                      aria-pressed={!!diningFlag(fields)}
                      onClick={() =>
                        setFields((x) => ({
                          ...x,
                          receiptCategory: diningFlag(x) ? "冇食肆單" : "有食肆單",
                        }))
                      }
                      className={cn(
                        "mt-3 h-11 px-4 rounded-full text-[15px] font-bold",
                        diningFlag(fields)
                          ? "bg-[#FEE64E] text-[#10352A]"
                          : "bg-[#1C6350] text-white",
                      )}
                    >
                      {diningFlag(fields) ? "✓ 有餐廳單" : "入面有餐廳單？"}
                    </button>
                  )}
                </div>
              )}

              {limitMsg && (
                <div
                  data-testid="daily-limit"
                  className="rounded-2xl px-4 py-3 bg-[#FFF0C2] text-[#5C3B00] text-sm leading-relaxed"
                >
                  {limitMsg}
                  <div className="text-xs mt-1 opacity-80">
                    手上同時有幾多張都冇問題，淨係限每日放幾多張。
                  </div>
                </div>
              )}

              {s.shopLabel && (
                <Section title={s.shopLabel}>
                  <input
                    value={shop}
                    onChange={(e) => setShop(e.target.value.slice(0, 30))}
                    placeholder="輸入舖頭名"
                    aria-label={s.shopLabel}
                    className="w-full h-12 px-4 rounded-2xl border border-border bg-card outline-none"
                  />
                  <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 scrollbar-hide">
                    {(shops.length && shop.trim() && shopMatches(shop, shops).length
                      ? shopMatches(shop, shops).map((x) => x.name)
                      : ownShops(s.shopSuggestions, shops)
                    ).map((n) => (
                      <Chip key={n} active={shop === n} onClick={() => setShop(n)}>
                        {n}
                      </Chip>
                    ))}
                  </div>
                  {mall &&
                    shops.length > 0 &&
                    normShop(shop).length >= 2 &&
                    !shopInList(shop, shops) && (
                      <div
                        className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900 leading-relaxed"
                        data-testid="shop-not-in-mall"
                      >
                        我哋 {mall.name} 嘅舖頭名單入面搵唔到「{shop.trim()}
                        」。可能係我哋名單未齊，或者打錯字、身處另一個商場，自己睇清楚先放。
                      </div>
                    )}
                </Section>
              )}

              {clockMode && shownFields.filter(essentialField).map(renderField)}
              {s.id === "offer" && direction === "have" && (
                <Section title="張券幾時到期？" hint={fields.today === "1" ? "最遲今晚 23:59 落架" : undefined}>
                  <div className="flex gap-2">
                    <Chip active={fields.today === "1"} onClick={() => setFields((x) => ({ ...x, today: "1" }))}>
                      今日
                    </Chip>
                    <Chip active={fields.today === "0"} onClick={() => setFields((x) => ({ ...x, today: "0" }))}>
                      聽日或之後
                    </Chip>
                  </div>
                </Section>
              )}
              {((s.id === "parking" && direction === "have") ||
                (s.id === "offer" && direction === "have")) && (
                <div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => onPhoto(e.target.files?.[0])}
                  />
                  {s.id === "offer" && (
                    <button
                      onClick={() => fileRef.current?.click()}
                      disabled={ocrBusy}
                      className="h-12 px-5 rounded-full bg-[#CFE6DA] inline-flex items-center gap-2 text-[16px] font-black"
                    >
                      {ocrBusy ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <Camera className="w-5 h-5" />
                      )}
                      {ocrBusy ? "讀緊…" : "影張券"}
                    </button>
                  )}
                  {ocrNote && <div className="text-xs text-muted-foreground mt-1.5">{ocrNote}</div>}
                  {s.id === "offer" && direction === "have" && (
                    <div className="text-xs text-muted-foreground mt-1.5">
                      張相唔會上傳。唔好寫兌換碼。
                    </div>
                  )}
                  {s.id === "parking" && receiptCheck && (
                    <div className="mt-2 space-y-1.5" data-testid="receipt-check">
                      {receiptCheck.date.status === "other" && dateOverride ? (
                        <div
                          className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900"
                          data-testid="receipt-date-override"
                        >
                          你話張單係今日（讀到 {receiptCheck.date.label}
                          ，係讀錯咗）。要嘅人會喺現場睇清楚日期，唔係今日換唔到泊車。
                          <button onClick={() => setDateOverride(false)} className="underline ml-1">
                            撤回
                          </button>
                        </div>
                      ) : receiptCheck.date.status === "other" ? (
                        <div
                          className="text-sm rounded-xl px-3 py-2.5 bg-red-50 text-red-800 leading-relaxed space-y-2"
                          data-testid="receipt-date-bad"
                        >
                          <div>
                            <b>讀到張單日期係 {receiptCheck.date.label}，唔係今日。</b>
                            商場一般只收即日單據，唔係今日就放唔到。
                          </div>
                          <button
                            data-testid="receipt-date-ok"
                            onClick={() => setDateOverride(true)}
                            className="w-full h-10 rounded-xl bg-white border border-red-200 font-bold text-red-800"
                          >
                            張單係今日，係讀錯咗
                          </button>
                        </div>
                      ) : receiptCheck.date.status === "unknown" ? (
                        <div className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900">
                          讀唔到張單日期。記得要係今日嘅單據先放。
                        </div>
                      ) : (
                        <div className="text-xs text-[#0B5C43] font-semibold">✓ 張單係今日嘅</div>
                      )}
                      {receiptCheck.shop ? (
                        <div className="text-xs text-[#0B5C43] font-semibold">
                          ✓ 張單係 {receiptCheck.shop.name}
                        </div>
                      ) : receiptCheck.otherMall && mall ? (
                        <div
                          className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900 leading-relaxed"
                          data-testid="receipt-other-mall"
                        >
                          張單好似係 {receiptCheck.otherMall.name} 嘅單，唔係 {mall.name}
                          。可能係我哋讀錯，自己睇清楚張單係咪呢個商場嘅。
                        </div>
                      ) : shops.length > 0 && mall ? (
                        <div
                          className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900 leading-relaxed"
                          data-testid="receipt-shop-unknown"
                        >
                          張單上面搵唔到 {mall.name}{" "}
                          嘅舖頭名。可能係我哋讀唔到或者名單未齊，自己睇清楚張單係咪呢個商場嘅。
                        </div>
                      ) : null}
                    </div>
                  )}
                  {s.id === "parking" && (parts || fields.receiptAmount) && (
                    <ReceiptParts
                      parts={parts}
                      busy={ocrBusy}
                      stacking={mall?.stacking}
                      onAdd={() => addFileRef.current?.click()}
                      onChange={(i, amount) =>
                        setParts(
                          (cur) => cur && cur.map((r, k) => (k === i ? { ...r, amount } : r)),
                        )
                      }
                      onRemove={removePart}
                      onDateOk={() => setDateOverride(true)}
                      dateOverride={dateOverride}
                    />
                  )}
                  <input
                    ref={addFileRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      void onAddPhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  {!parts && ocrOptions.length > 1 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {ocrOptions.map((n) => {
                        const key = s.id === "offer" ? "faceValue" : "receiptAmount";
                        const v = fmtAmount(n);
                        return (
                          <Chip
                            key={n}
                            active={fields[key] === v}
                            onClick={() => setFields((x) => ({ ...x, [key]: v }))}
                          >
                            ${v}
                          </Chip>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {s.id === "groupbuy" && (
                <Section title="夾咩？">
                  <div className="flex flex-wrap gap-2">
                    {GROUPBUY_DEALS.map((d) => (
                      <Chip
                        key={d}
                        active={fields.deal === d}
                        onClick={() => setFields({ ...fields, deal: d })}
                      >
                        {d}
                      </Chip>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 h-12 px-4 rounded-2xl border border-border bg-card">
                    <input
                      value={
                        fields.deal && !GROUPBUY_DEALS.includes(fields.deal) ? fields.deal : ""
                      }
                      onChange={(e) => setFields({ ...fields, deal: e.target.value.slice(0, 60) })}
                      placeholder="或者自己寫，例如 滿 $500 減 $100"
                      aria-label="自己寫"
                      className="flex-1 min-w-0 bg-transparent outline-none"
                    />
                    {String(fields.deal ?? "").length > 40 && (
                      <span className="text-[14px] text-muted-foreground shrink-0">{String(fields.deal).length}/60</span>
                    )}
                  </div>
                </Section>
              )}

              {!clockMode && shownFields.filter(essentialField).map(renderField)}

              {s.hasPrice && (
                <Section
                  title={
                    direction === "want"
                      ? "你願意俾幾多錢？"
                      : s.id === "dining"
                        ? "想收幾多多謝金？"
                        : "想收幾多？"
                  }
                  hint={s.id === "dining" ? "多謝你讓飛，唔係賣飛" : undefined}
                >
                  <div className="grid grid-cols-[1fr_1fr_1fr_1.25fr] gap-2">
                    {[0, ...quickPrices].map((v) => {
                      const on = v === 0 ? free : !free && price !== "" && Number(price) === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            setFree(v === 0);
                            setPrice(v === 0 ? "" : String(v));
                          }}
                          className={cn(
                            "h-14 rounded-[18px] text-[19px] font-black",
                            on ? "bg-[#094E3C] text-white" : "bg-card",
                          )}
                        >
                          {v === 0 ? "免費" : `$${v}`}
                        </button>
                      );
                    })}
                    <div
                      className={cn(
                        "min-w-0 flex items-center gap-1 h-14 px-3 rounded-[18px] border-2 bg-card",
                        quickPrices.length === 0
                          ? "col-span-3"
                          : quickPrices.length === 1
                            ? "col-span-2"
                            : "",
                        priceBlocked
                          ? "border-red-400"
                          : overSuggest || pc?.level === "over"
                            ? "border-amber-400"
                            : customOn
                              ? "border-[#094E3C]"
                              : "border-transparent",
                      )}
                    >
                      {customOn && <span className="font-black">$</span>}
                      <input
                        inputMode="numeric"
                        value={customOn ? price : ""}
                        onChange={(e) => {
                          setFree(false);
                          setPrice(e.target.value.replace(/[^\d]/g, "").slice(0, 5));
                        }}
                        placeholder="自己填"
                        aria-label="價錢"
                        className="flex-1 min-w-0 w-full bg-transparent outline-none text-[18px] font-black placeholder:text-[15px] placeholder:font-bold placeholder:text-[#4C6459]"
                      />
                    </div>
                  </div>
                  {!mall && s.id === "parking" && direction !== "want" && (
                    <div
                      data-testid="no-mall-price"
                      className="text-xs rounded-xl px-3 py-2 leading-relaxed bg-background text-muted-foreground"
                    >
                      去到商場先計到幾多鐘同建議價。
                    </div>
                  )}
                  {noRate && (
                    <div
                      data-testid="no-rate"
                      className="text-xs rounded-xl px-3 py-2 leading-relaxed bg-amber-50 text-amber-900"
                    >
                      呢個商場未有時租資料，放之前問清楚換唔換到。
                    </div>
                  )}
                  {pc && pc.level !== "ok" && (
                    <div
                      data-testid="fair-price"
                      className={cn(
                        "text-xs rounded-xl px-3 py-2 leading-relaxed",
                        pc.level === "blocked"
                          ? "bg-red-50 text-red-800"
                          : pc.level === "over"
                            ? "bg-amber-50 text-amber-900"
                            : "bg-background text-muted-foreground",
                      )}
                    >
                      {pc.level === "blocked" ? (
                        <>
                          <b>{limitText.priceTooHigh(pc.cap, rules.priceBlockMultiple)}</b> 參考價 $
                          {pc.ref}（{pc.basis}）。
                        </>
                      ) : (
                        <>
                          高過參考價 <b>${pc.ref}</b>，可能冇人要。
                        </>
                      )}
                    </div>
                  )}
                  {overSuggest && pc?.level !== "over" && pc?.level !== "blocked" && (
                    <div
                      data-testid="price-hint"
                      className="text-[15px] rounded-xl px-3 py-2 bg-amber-50 text-amber-900"
                    >
                      高過建議價 ${suggestion?.max}，可能冇人要。
                    </div>
                  )}
                </Section>
              )}

              {/* 更多設定：有預設，唔改都得 */}
              <div className="bg-card rounded-[20px]">
                <button
                  type="button"
                  onClick={() => setMoreOpen(!moreOpen)}
                  aria-expanded={moreOpen}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left"
                >
                  <span className="min-w-0">
                    <span className="block text-[17px] font-bold">
                      {leaveAt ? `${fmtClock(leaveAt)} ${scenario === "dining" && direction === "have" ? "叫到" : "落架"}（撳呢度改）` : "幾時走？"}
                      {mall ? `・${shortMall(mall.name)}` : ""}
                    </span>
                    <span className="block text-[14px] text-muted-foreground truncate">
                      {moreSummary}
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      "w-4 h-4 shrink-0 text-muted-foreground transition-transform",
                      moreOpen && "rotate-180",
                    )}
                  />
                </button>
                {moreOpen && (
                  <div className="px-4 pb-4 space-y-6">
                    {s.id === "groupbuy" && (
                      <Section
                        title="除咗你，仲要幾多人一齊夾？"
                        hint="買二送一就揀 2 個人；夠人先算配對成功"
                      >
                        <div className="flex gap-2">
                          {[1, 2, 3].map((n) => (
                            <Chip key={n} active={needCount === n} onClick={() => setNeedCount(n)}>
                              {n} 個人
                            </Chip>
                          ))}
                        </div>
                      </Section>
                    )}

                    {shownFields.filter((f) => !essentialField(f)).map(renderField)}

                    {s.hasPrice && !free && (
                      <Section
                        title={direction === "want" ? "你可以點俾錢" : "你收邊種錢"}
                        hint="下次會自動記住"
                      >
                        <div className="flex flex-wrap gap-2">
                          {PAY_METHODS.map((p) => {
                            const on = pay.includes(p.id);
                            return (
                              <Chip
                                key={p.id}
                                active={on}
                                onClick={() =>
                                  setPay(on ? pay.filter((x) => x !== p.id) : [...pay, p.id])
                                }
                              >
                                {p.label}
                              </Chip>
                            );
                          })}
                        </div>
                      </Section>
                    )}

                    <Section
                      title={s.timeQuestion}
                      hint={
                        leaveAt
                          ? `大約 ${fmtClock(leaveAt)} ${timeWord}，${fmtClock(leaveAt)} 自動落架`
                          : undefined
                      }
                    >
                      <div className="flex flex-wrap gap-2">
                        {[15, 30, 60].map((m) => (
                          <Chip key={m} active={leaveMode === m} onClick={() => setLeaveMode(m)}>
                            {m === 60 ? "1 個鐘後" : `${m} 分鐘後`}
                          </Chip>
                        ))}
                        <Chip
                          active={leaveMode === "custom"}
                          onClick={() => setLeaveMode("custom")}
                        >
                          自己揀時間
                        </Chip>
                      </div>
                      {leaveMode === "custom" && (
                        <input
                          type="time"
                          value={customTime}
                          onChange={(e) => setCustomTime(e.target.value)}
                          aria-label="時間"
                          className="h-12 px-4 rounded-2xl border border-border bg-card outline-none"
                        />
                      )}
                    </Section>

                    <Section title="備註（可以唔填）" hint="所有人都睇到；唔好寫電話或者個人資料">
                      <textarea
                        value={remark}
                        onChange={(e) => setRemark(e.target.value.slice(0, REMARK_MAX))}
                        rows={2}
                        placeholder={REMARK_PLACEHOLDER[s.id]}
                        aria-label="備註"
                        className="w-full px-4 py-3 rounded-2xl border border-border bg-background outline-none resize-none text-[15px]"
                      />
                      {remark.length > 0 && (
                        <div className="text-xs text-muted-foreground text-right">
                          {remark.length}/{REMARK_MAX}
                        </div>
                      )}
                    </Section>

                    {s.id !== "groupbuy" && (
                      <label className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-sm">未到商場嘅人都可以接</div>
                          <div className="text-xs text-muted-foreground">
                            {acceptEnRoute
                              ? "未到商場嘅人都可以接，最多 30 分鐘到。配對咗之後佢喺路上，你無故取消會記一次臨時取消；佢遲到 5 分鐘你可以取消並重新放出（記佢一次遲到）"
                              : "而家只俾已經喺商場嘅人接"}
                          </div>
                        </div>
                        <Switch checked={acceptEnRoute} onCheckedChange={setAcceptEnRoute} />
                      </label>
                    )}

                    <label className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-sm">自動配對</div>
                        <div className="text-xs text-muted-foreground">
                          {`唔得閒望住部機就開：第一個喺商場撳「${s.id === "groupbuy" ? "我夾" : "有興趣"}」嘅人即刻配對，唔使你揀；之後一樣要約見面${s.id === "groupbuy" ? "" : direction === "want" ? "、攞到先俾錢" : s.id === "parking" ? "、換到先收錢" : "、交收先收錢"}。放咗之後都可以開／閂`}
                        </div>
                      </div>
                      <Switch checked={autoAccept} onCheckedChange={setAutoAccept} />
                    </label>
                  </div>
                )}
              </div>

              <Fold title="放之前要知">
                {s.id === "parking" && <ParkingHandover mall={mall} />}
                <ScenarioTips
                  scenario={s.id}
                  role={authorRole(direction)}
                  mall={mall}
                  title="留意"
                />
              </Fold>
            </>
          )
        )}
      </div>

      {scenario && scenario !== "groupbuy" && (
        <BottomBar>
          <button
            onClick={submit}
            disabled={
              !!missing || submitting || !!limitMsg || priceBlocked || receiptBlocked || fragBlocked
            }
            className="w-full h-[60px] rounded-full bg-[#FDB801] text-[#10352A] font-black text-[20px] disabled:bg-[#E6EAE4] disabled:text-[#4C6459]"
          >
            {submitLabel}
          </button>
          <div
            className="text-center text-[14px] text-muted-foreground"
            data-testid="publish-summary"
          >
            {s?.id === "groupbuy"
              ? "一齊買，錢點分自己傾"
              : wantMode
                ? `${s?.id === "parking" ? "換到" : "攞到"}先俾錢`
                : s?.id === "parking"
                  ? "確認係今日真單；張單自己揸住"
                  : `確認張${s?.id === "dining" ? "飛" : "券"}係真、轉得俾人`}
          </div>
        </BottomBar>
      )}

      <RegisterSheet
        open={regOpen}
        onClose={() => setRegOpen(false)}
        reason="登記咗就即刻幫你發佈"
        onDone={() => {
          setRegOpen(false);
          setTimeout(() => void (scenario === "groupbuy" && groupRef.current ? submitGroup(groupRef.current) : submit()), 0);
        }}
      />
    </AppLayout>
  );
}

/**
 * 幾張單加埋計：例如餐廳 $195 + 便利店 $9 夠 $200 換泊車。
 * 一張嘅時候淨係出「加多張單」掣；加咗之後逐張列出（每張金額改得、刪得）。
 */
function ReceiptParts({
  parts,
  busy,
  stacking,
  onAdd,
  onChange,
  onRemove,
  onDateOk,
  dateOverride,
}: {
  parts: { amount: string; date: ReceiptDateCheck | null; shop: MallShop | null }[] | null;
  busy: boolean;
  stacking: string | null | undefined;
  onAdd: () => void;
  onChange: (i: number, amount: string) => void;
  onRemove: (i: number) => void;
  onDateOk: () => void;
  dateOverride: boolean;
}) {
  const rule = stackRule(stacking);
  if (rule.max === 1) return null; // 商場唔准夾單，唔好引人加
  const n = parts?.length ?? 1;
  const canAdd = rule.max == null || n < rule.max;
  const total = parts?.reduce((a, r) => a + (Number(r.amount) || 0), 0) ?? 0;
  const shopIds = (parts ?? []).map((r) => r.shop?.name).filter(Boolean) as string[];
  const sameShop = new Set(shopIds).size < shopIds.length;
  const small = rule.minEach
    ? (parts ?? []).filter((r) => (Number(r.amount) || 0) < rule.minEach!)
    : [];
  const badDate = (parts ?? []).some((r) => r.date?.status === "other");

  return (
    <div className="mt-2 space-y-2" data-testid="receipt-parts">
      {parts && (
        <div className="rounded-2xl bg-card border border-border p-3 space-y-2">
          <div className="text-xs font-bold text-muted-foreground">{parts.length} 張單加埋計</div>
          {parts.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-10 shrink-0">第 {i + 1} 張</span>
              <div className="flex items-center gap-1 h-10 px-3 rounded-xl border border-border bg-background w-28 shrink-0">
                <span className="text-sm text-muted-foreground">$</span>
                <input
                  inputMode="decimal"
                  value={r.amount}
                  onChange={(e) => onChange(i, cleanMoneyInput(e.target.value))}
                  aria-label={`第 ${i + 1} 張單金額`}
                  className="w-full bg-transparent outline-none text-sm font-bold"
                />
              </div>
              <span className="text-xs min-w-0 flex-1 truncate">
                {r.shop ? r.shop.name : ""}
                {r.date?.status === "other" ? (
                  <span className="text-red-700 font-semibold"> {r.date.label}・唔係今日</span>
                ) : r.date?.status === "today" ? (
                  <span className="text-[#0B5C43]"> ✓今日</span>
                ) : null}
              </span>
              <button
                type="button"
                onClick={() => onRemove(i)}
                aria-label={`刪走第 ${i + 1} 張單`}
                className="w-8 h-8 grid place-items-center rounded-full text-muted-foreground hover:bg-accent shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
          <div className="flex justify-between text-sm font-black border-t border-border pt-2">
            <span>加埋</span>
            <span>${fmtAmount(Math.round(total * 10) / 10)}</span>
          </div>
          {sameShop && (
            <div className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900">
              有兩張好似係同一間舖。好多商場要「唔同舖」嘅單先加埋計，自己睇清楚。
            </div>
          )}
          {small.length > 0 && (
            <div className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900">
              呢個商場每張單最少 ${rule.minEach} 先計得，有張未夠，加埋都可能唔計。
            </div>
          )}
          {rule.max != null && parts.length > rule.max && (
            <div className="text-xs rounded-xl px-3 py-2 bg-amber-50 text-amber-900">
              呢個商場最多 {rule.max} 張加埋計。
            </div>
          )}
          {badDate && !dateOverride && (
            <button
              type="button"
              onClick={onDateOk}
              className="w-full h-10 rounded-xl bg-white border border-red-200 text-sm font-bold text-red-800"
            >
              全部都係今日嘅單，係讀錯咗
            </button>
          )}
        </div>
      )}
      {canAdd && (
        <button
          type="button"
          onClick={onAdd}
          disabled={busy}
          data-testid="add-receipt"
          className="h-10 px-4 rounded-full border border-dashed border-[#14704F] bg-[#E3F5EC] text-[#0B5C43] inline-flex items-center gap-1.5 text-sm font-bold disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          加多張其他舖頭嘅單
        </button>
      )}
      {(parts?.length ?? 0) > 1 && (
        <div className="text-xs text-muted-foreground">
          有啲商場唔收幾張單加埋計，放之前最好問清楚。
        </div>
      )}
    </div>
  );
}
