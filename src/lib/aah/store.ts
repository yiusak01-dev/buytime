import { pauseDays, pauseMs } from "./penalty";
import { toast } from "sonner";
import { useEffect, useSyncExternalStore } from "react";
import type { AahMall, DoneRow, Interest, Match, Message, Outfit, Post, User } from "./types";
import { SCENARIOS } from "./scenarios";
import { quoteParkingReceipt } from "./pricing";
import { POINTS, canEarnPoints } from "./points";
import { cancelIsLate, sortInterests } from "./enroute";
import { nicknameProblem, nextNicknameChangeAt } from "./nickname";
import { DEFAULT_RULES, dailyLimitMessage, priceCheck, type Rules } from "./rules";
import {
  createRemote,
  detectRemote,
  type InterestOpts,
  type LocalPrefs,
  type Remote,
  type RemoteSettings,
} from "./remote";

/**
 * 兩個模式：
 *  - 雲端（remote）：Supabase 嘅 aah_* 資料表已經開咗，post 同配對大家都睇到
 *  - 示範（local）：資料表未開，所有嘢存喺呢部電話（localStorage），有示範 post
 * 開 app 時自動偵測。畫面只用 `aah` 嘅 async action，唔使理係邊個模式。
 */

const KEY = "aah:v1";
const MIN = 60 * 1000;
export const DAY = 24 * 60 * MIN;
export const BAN_DAYS = 30;
export const MAX_PINNED_PER_MALL = 10;
export const PIN_MINUTES = 15;
export const PIN_PROMPT_AFTER_MIN = 15;
export const CHAT_CLOSE_AFTER_MIN = 30;
/** 全部人到齊之後，冇人撳「交收完成」幾耐自動完成（同伺服器 aah__auto_complete_handover 一樣） */
export const HANDOVER_AUTO_MIN = 60;
export const DINING_POSTS_PER_DAY = 3;
export const LEAVE_GRACE_MIN = 5;

type State = {
  user: User;
  posts: Post[];
  matches: Match[];
};

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

function freshUser(): User {
  return {
    id: uid("me"),
    registered: false,
    points: 0,
    lifetimePoints: 0,
    completed: 0,
    noShows: 0,
    onboarded: false,
    notifyCats: ["parking", "dining", "offer", "groupbuy"],
    notifyOpportunities: true,
    notifyPromotions: false,
    defaultPayMethods: ["cash", "payme"],
    testMallId: null,
    pinCredits: 0,
    arrivalShown: {},
    pointLog: [],
    voucherRequests: [],
  };
}

function load(): State {
  if (typeof window === "undefined") return { user: freshUser(), posts: [], matches: [] };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as State;
      return {
        user: { ...freshUser(), ...parsed.user },
        posts: parsed.posts ?? [],
        matches: parsed.matches ?? [],
      };
    }
  } catch {
    /* 讀唔到就由頭開始 */
  }
  // 雲端模式唔會存 aah:v1，用返之前儲低嘅設定（例如已經睇過歡迎頁、測試位置），唔好每次重新載入都跳返歡迎頁
  try {
    const prefsRaw = window.localStorage.getItem("aah:prefs");
    if (prefsRaw) {
      const p = JSON.parse(prefsRaw);
      return {
        user: {
          ...freshUser(),
          onboarded: !!p.onboarded,
          testMallId: p.testMallId ?? null,
          arrivalShown: p.arrivalShown ?? {},
          outfitToday: p.outfitToday,
        },
        posts: [],
        matches: [],
      };
    }
  } catch {
    /* 用預設 */
  }
  return { user: freshUser(), posts: [], matches: [] };
}

let state: State = load();
let listeners: Array<() => void> = [];

function persist() {
  if (typeof window === "undefined" || mode === "remote") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* 私密瀏覽等情況寫唔到，照用記憶體 */
  }
}

function set(next: State) {
  state = next;
  persist();
  listeners.forEach((l) => l());
}

function patchPost(id: string, fn: (p: Post) => Post) {
  set({ ...state, posts: state.posts.map((p) => (p.id === id ? fn(p) : p)) });
}

function patchMatch(id: string, fn: (m: Match) => Match) {
  set({ ...state, matches: state.matches.map((m) => (m.id === id ? fn(m) : m)) });
}

function sysMsg(text: string): Message {
  return { id: uid("msg"), from: "system", text, at: Date.now() };
}

/** 香港時間 HH:MM */
function fmtHm(ts: number) {
  const d = new Date(ts + 8 * 3600 * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export function todayKey(ts = Date.now()) {
  const d = new Date(ts + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export function isBanned(u: User, now = Date.now()) {
  return !!u.bannedUntil && u.bannedUntil > now;
}

export function displayName(u: User) {
  return u.nickname || "你";
}

/* ---------------- 示範用戶 ---------------- */

const DEMO_OUTFITS: Outfit[] = [
  {
    hair: "short",
    top: { style: "tshirt", color: "#1F2937" },
    bottom: { style: "pants", color: "#1E3A8A" },
    outer: { style: "none", color: "#000" },
    accessories: ["cap"],
  },
  {
    hair: "long",
    top: { style: "shirt", color: "#F9FAFB" },
    bottom: { style: "skirt", color: "#111827" },
    outer: { style: "coat", color: "#A16207" },
    accessories: ["handbag"],
  },
  {
    hair: "long",
    top: { style: "sweater", color: "#DC2626" },
    bottom: { style: "pants", color: "#374151" },
    outer: { style: "none", color: "#000" },
    accessories: ["glasses", "backpack"],
  },
  {
    hair: "short",
    top: { style: "shirt", color: "#2563EB" },
    bottom: { style: "shorts", color: "#9CA3AF" },
    outer: { style: "jacket", color: "#15803D" },
    accessories: [],
  },
];

export const DEMO_PEOPLE = [
  { id: "demo-ming", name: "阿明", outfit: DEMO_OUTFITS[0] },
  { id: "demo-karen", name: "Karen", outfit: DEMO_OUTFITS[1] },
  { id: "demo-shan", name: "小珊", outfit: DEMO_OUTFITS[2] },
  { id: "demo-ken", name: "Ken", outfit: DEMO_OUTFITS[3] },
  { id: "demo-chan", name: "陳生", outfit: DEMO_OUTFITS[0] },
];

function demoPerson(id: string) {
  return DEMO_PEOPLE.find((p) => p.id === id) ?? DEMO_PEOPLE[0];
}

/* ---------------- Actions ---------------- */

const local = {
  get: () => state,
  subscribe(fn: () => void) {
    listeners.push(fn);
    return () => {
      listeners = listeners.filter((l) => l !== fn);
    };
  },

  updateUser(patch: Partial<User>) {
    set({ ...state, user: { ...state.user, ...patch } });
  },

  register(phone: string, nickname: string) {
    set({
      ...state,
      user: { ...state.user, registered: true, phone, nickname, registeredAt: Date.now() },
    });
  },

  resetDemo() {
    set({ user: { ...freshUser(), onboarded: true }, posts: [], matches: [] });
  },

  /** 確保呢個商場有示範 post（其他用戶），方便試用 */
  ensureDemoPosts(mall: AahMall) {
    const now = Date.now();
    const alive = state.posts.some(
      (p) => p.demo && p.mallId === mall.id && p.status === "open" && p.leaveAt > now,
    );
    if (alive) return;
    const q = quoteParkingReceipt(mall, 620, now);
    const base = {
      mallId: mall.id,
      mallName: mall.name,
      verifiedOnSite: true,
      status: "open" as const,
      interests: [],
      viewCount: 0,
      autoAccept: false,
      demo: true,
    };
    const posts: Post[] = [
      {
        ...base,
        id: uid("p"),
        scenario: "parking",
        direction: "have",
        shop: "停車場",
        fields: { receiptAmount: 620, hours: q.hours || 2 },
        price: q.suggestMax != null ? Math.max(5, q.suggestMax - 5) : 15,
        payMethods: ["cash", "payme"],
        leaveAt: now + 25 * MIN,
        createdAt: now - 3 * MIN,
        authorId: "demo-ming",
        authorName: "阿明",
        pushedCount: 34,
      },
      {
        ...base,
        id: uid("p"),
        scenario: "dining",
        direction: "have",
        shop: "鼎泰豐",
        fields: { queueNo: "A038", partySize: 2, calling: "A021" },
        price: 20,
        payMethods: ["cash", "fps"],
        leaveAt: now + 30 * MIN,
        createdAt: now - 6 * MIN,
        authorId: "demo-karen",
        authorName: "Karen",
        pushedCount: 41,
      },
      {
        ...base,
        id: uid("p"),
        scenario: "groupbuy",
        direction: "join",
        shop: "Nike",
        fields: { deal: "第二件半價", note: "波鞋" },
        price: null,
        payMethods: [],
        leaveAt: now + 40 * MIN,
        createdAt: now - 2 * MIN,
        authorId: "demo-shan",
        authorName: "小珊",
        pushedCount: 128,
        needCount: 1,
      },
      {
        ...base,
        id: uid("p"),
        scenario: "offer",
        direction: "have",
        shop: "屈臣氏",
        fields: { title: "$50 現金券（今日到期）", faceValue: 50 },
        price: 20,
        payMethods: ["cash", "payme", "octopus"],
        leaveAt: now + 20 * MIN,
        createdAt: now - 9 * MIN,
        authorId: "demo-ken",
        authorName: "Ken",
        pushedCount: 27,
      },
      {
        ...base,
        id: uid("p"),
        scenario: "parking",
        direction: "have",
        shop: "停車場",
        fields: { receiptAmount: 320, hours: quoteParkingReceipt(mall, 320, now).hours || 1, receiptType: "電子單" },
        price: 8,
        payMethods: ["cash", "payme"],
        leaveAt: now + 35 * MIN,
        createdAt: now - 12 * MIN,
        authorId: "demo-wing",
        authorName: "阿詠",
        pushedCount: 19,
      },
      {
        ...base,
        id: uid("p"),
        scenario: "dining",
        direction: "have",
        shop: "一蘭",
        fields: { queueNo: "B018", partySize: 1, calling: "B009" },
        price: 0,
        payMethods: [],
        leaveAt: now + 22 * MIN,
        createdAt: now - 15 * MIN,
        authorId: "demo-ho",
        authorName: "阿豪",
        pushedCount: 22,
      },
      {
        ...base,
        id: uid("p"),
        scenario: "parking",
        direction: "want",
        shop: "停車場",
        fields: { hours: 2 },
        price: 15,
        payMethods: ["cash"],
        leaveAt: now + 15 * MIN,
        createdAt: now - 1 * MIN,
        authorId: "demo-chan",
        authorName: "陳生",
        pushedCount: 34,
      },
    ];
    set({
      ...state,
      // 封鎖咗嘅人：重新整示範 post 都唔好再出返嚟
      posts: [
        ...posts.filter((p) => !readLocalBlocks().some((b) => b.userId === p.authorId)),
        ...state.posts.filter((p) => !(p.demo && p.mallId === mall.id)),
      ],
    });
  },

  createPost(
    input: Omit<
      Post,
      "id" | "createdAt" | "authorId" | "authorName" | "status" | "interests" | "viewCount"
    >,
  ) {
    const post: Post = {
      ...input,
      id: uid("p"),
      createdAt: Date.now(),
      authorId: state.user.id,
      authorName: displayName(state.user),
      status: "open",
      interests: [],
      viewCount: 0,
    };
    set({
      ...state,
      posts: [post, ...state.posts],
      user: {
        ...state.user,
        defaultPayMethods: input.payMethods.length
          ? input.payMethods
          : state.user.defaultPayMethods,
      },
    });
    return post;
  },

  viewPost(id: string) {
    const p = state.posts.find((x) => x.id === id);
    if (!p || p.authorId === state.user.id) return;
    patchPost(id, (x) => ({ ...x, viewCount: x.viewCount + 1 }));
  },

  cancelPost(id: string) {
    patchPost(id, (p) => ({ ...p, status: "cancelled", pinnedUntil: undefined }));
  },

  extendPost(id: string, minutes: number) {
    const cur = state.posts.find((p) => p.id === id);
    const used = !!cur && (cur.hadInterest || cur.interests.length > 0);
    if (used && (cur.extendedAfter ?? 0) >= 1) throw new Error("extend used");
    const hkDay = (t: number) => Math.floor((t + 8 * 3600_000) / 86400_000);
    if (cur?.fields.today === "1" && hkDay(Math.max(cur.leaveAt, Date.now()) + minutes * MIN) !== hkDay(cur.createdAt)) throw new Error("expires today");
    patchPost(id, (p) => ({
      ...p,
      hadInterest: used,
      extendedAfter: (p.extendedAfter ?? 0) + (used ? 1 : 0),
      // 過咗鐘再放：之前嘅人唔會自動入返嚟
      interests: p.leaveAt <= Date.now() ? p.interests.filter((i) => i.status !== "pending") : p.interests,
      status: p.status === "expired" ? "open" : p.status,
      leaveAt: Math.max(p.leaveAt, Date.now()) + minutes * MIN,
      // 夾單：見面時間一齊推後
      fields: p.fields.meetAt
        ? { ...p.fields, meetAt: Number(p.fields.meetAt) + Math.max(p.leaveAt, Date.now()) + minutes * MIN - p.leaveAt }
        : p.fields,
    }));
    // 已經夾咗（未齊人）嗰個配對，見面時間一齊跟
    const moved = state.posts.find((p) => p.id === id);
    if (moved?.matchId && moved.fields.meetAt) {
      const t = Number(moved.fields.meetAt);
      patchMatch(moved.matchId, (x) => (x.status === "active" ? { ...x, meetAt: t } : x));
    }
  },

  updateCalling(id: string, calling: string, mins?: number) {
    patchPost(id, (p) => ({
      ...p,
      fields: calling.trim() ? { ...p.fields, calling: calling.trim().slice(0, 10) } : p.fields,
      leaveAt: mins ? Math.min(p.leaveAt, Date.now() + mins * MIN) : p.leaveAt,
    }));
  },

  expirePost(id: string) {
    patchPost(id, (p) =>
      p.status === "open" ? { ...p, status: "expired", pinnedUntil: undefined } : p,
    );
  },

  pinPost(id: string, opts: { useCredit: boolean; extraPushed: number }) {
    const now = Date.now();
    patchPost(id, (p) => ({
      ...p,
      pinnedUntil: Math.min(Math.max(p.pinnedUntil ?? now, now) + PIN_MINUTES * MIN, p.leaveAt),
      pushedCount: p.pushedCount + opts.extraPushed,
    }));
    if (opts.useCredit)
      set({
        ...state,
        user: { ...state.user, pinCredits: Math.max(0, state.user.pinCredits - 1) },
      });
  },

  /** 買家撳「有興趣」；opts.etaMin = 我去緊 */
  expressInterest(postId: string, text: string, offer?: number, opts: InterestOpts = {}) {
    const me = state.user;
    const p = state.posts.find((x) => x.id === postId);
    if (!p || p.status !== "open") return;
    if (readLocalBlocks().some((b) => b.userId === p.authorId)) throw new Error("blocked");
    const enRoute = opts.etaMin != null;
    if (enRoute) {
      if (p.scenario === "groupbuy" || p.acceptEnRoute === false)
        throw new Error("en route not allowed");
      if (Date.now() + opts.etaMin! * MIN > p.leaveAt - 5 * MIN) throw new Error("eta too late");
    }
    const existing = p.interests.find((i) => i.userId === me.id);
    const msg = { from: me.id, text, at: Date.now() };
    const route = enRoute
      ? { enRoute: true, etaAt: Date.now() + opts.etaMin! * MIN }
      : opts.onSite && existing?.enRoute
        ? { enRoute: false, etaAt: undefined }
        : {};
    if (existing) {
      patchPost(postId, (x) => ({
        ...x,
        interests: x.interests.map((i) =>
          i.userId === me.id
            ? { ...i, ...route, offer: offer ?? i.offer, messages: [...i.messages, msg] }
            : i,
        ),
      }));
    } else {
      const it: Interest = {
        userId: me.id,
        name: displayName(me),
        at: Date.now(),
        offer,
        messages: [msg],
        status: "pending",
        completed: me.completed,
        noShows: me.noShows,
        ...route,
      };
      patchPost(postId, (x) => ({ ...x, interests: [...x.interests, it] }));
    }
    const fresh = state.posts.find((x) => x.id === postId)!;
    // 自動配對只揀已喺場、照原價嘅人（出低價嘅留返俾放單嘅人揀）
    const fullPrice = offer == null || fresh.price == null || offer >= fresh.price;
    if (fresh.autoAccept && !existing && !enRoute && fullPrice) {
      return local.acceptInterest(postId, me.id);
    }
    // 示範：其他用戶嘅 post，賣家一陣就會覆
    if (fresh.demo && !existing) {
      setTimeout(() => {
        const cur = state.posts.find((x) => x.id === postId);
        if (!cur || cur.status !== "open") return;
        patchPost(postId, (x) => ({
          ...x,
          interests: x.interests.map((i) =>
            i.userId === me.id
              ? {
                  ...i,
                  messages: [
                    ...i.messages,
                    {
                      from: x.authorId,
                      text:
                        offer != null
                          ? `OK，$${offer} 得`
                          : SCENARIOS[x.scenario].id === "groupbuy"
                            ? "好呀，一齊夾"
                            : "仲喺度，嚟啦",
                      at: Date.now(),
                    },
                  ],
                }
              : i,
          ),
        }));
        local.acceptInterest(postId, me.id, offer);
      }, 1800);
    }
    return undefined;
  },

  /** 放咗之後開／閂自動配對；開嗰陣已經有人喺場等緊（照原價），即刻配對最早嗰個 */
  setAutoAccept(postId: string, on: boolean): string | undefined {
    const p = state.posts.find((x) => x.id === postId);
    if (!p || p.status !== "open") return;
    patchPost(postId, (x) => ({ ...x, autoAccept: on }));
    if (!on) return;
    const first = sortInterests(p.interests.filter((i) => i.status === "pending")).find(
      (i) => !i.enRoute && (i.offer == null || p.price == null || i.offer >= p.price),
    );
    return first ? local.acceptInterest(postId, first.userId) : undefined;
  },

  /** 賣家喺「有興趣」名單揀人 */
  acceptInterest(postId: string, userId: string, agreedPrice?: number): string | undefined {
    const p = state.posts.find((x) => x.id === postId);
    if (!p) return;
    const it = p.interests.find((i) => i.userId === userId);
    if (!it) return;
    const scen = SCENARIOS[p.scenario];
    const now = Date.now();
    const price = p.price == null ? null : (agreedPrice ?? it.offer ?? p.price);
    // 放單嗰陣講好幾時見（夾單）就跟返；冇就預 10 分鐘（泊車 5 分鐘）
    const set0 = Number(p.fields.meetAt ?? 0);
    const agreed = set0 > now + 2 * MIN ? set0 : null;
    const fallback = Math.max(Math.min(now + (p.scenario === "parking" ? 5 : 10) * MIN, p.leaveAt), now + 3 * MIN);

    let match = p.matchId ? state.matches.find((m) => m.id === p.matchId) : undefined;
    if (match && p.scenario === "groupbuy") {
      // 夾單：加人入同一個配對
      const updated: Match = {
        ...match,
        participants: [...match.participants, { userId, name: it.name }],
        messages: [...match.messages, sysMsg(`${it.name} 加入咗夾單`)],
        confirmedBy: match.confirmedBy.filter((id) => id === p.authorId),
      };
      set({ ...state, matches: state.matches.map((m) => (m.id === match!.id ? updated : m)) });
    } else {
      const authorName = p.authorName;
      match = {
        id: uid("m"),
        postId: p.id,
        scenario: p.scenario,
        mallId: p.mallId,
        mallName: p.mallName,
        shop: p.shop,
        price,
        payMethods: p.payMethods,
        authorId: p.authorId,
        participants: [
          { userId: p.authorId, name: authorName },
          { userId, name: it.name },
        ],
        meetPlace:
          p.scenario === "dining"
            ? `${p.shop}門口`
            : p.scenario === "parking"
              ? scen.meetPlaces[0]
              : `${p.shop}門口`,
        meetAt:
          it.enRoute && it.etaAt
            ? Math.min(Math.max(it.etaAt, now + 5 * MIN), p.leaveAt)
            : (agreed ?? fallback),
        confirmedBy: agreed && p.scenario === "groupbuy" && (p.needCount ?? 1) === 1 ? [p.authorId] : [],
        arrived: {},
        outfits: {},
        messages: [
          sysMsg(
            it.enRoute
              ? `配對成功！${it.name} 去緊，講咗 ${fmtHm(Math.min(Math.max(it.etaAt ?? now, now + 5 * MIN), p.leaveAt))} 前到。確認見面地點，到咗撳「我到咗」。`
              : "揀咗人喇！雙方確認時間地點先算約好，到咗撳「我到咗」。",
          ),
        ],
        status: "active",
        createdAt: now,
        enRouteUser: it.enRoute ? userId : undefined,
        etaAt:
          it.enRoute && it.etaAt
            ? Math.min(Math.max(it.etaAt, now + 5 * MIN), p.leaveAt)
            : undefined,
      };
      set({ ...state, matches: [match, ...state.matches] });
    }

    const joined = (state.matches.find((m) => m.id === match!.id)?.participants.length ?? 2) - 1;
    const full = p.scenario !== "groupbuy" || joined >= (p.needCount ?? 1);
    if (full && p.scenario === "groupbuy" && match.meetAt < now + 3 * MIN) patchMatch(match.id, (x) => ({ ...x, meetAt: now + 10 * MIN }));
    patchPost(postId, (x) => ({
      ...x,
      matchId: match!.id,
      status: full ? "matched" : "open",
      pinnedUntil: full ? undefined : x.pinnedUntil,
      interests: x.interests.map((i) =>
        i.userId === userId
          ? { ...i, status: "accepted" }
          : full && i.status === "pending"
            ? {
                ...i,
                status: "declined",
                messages: [
                  ...i.messages,
                  { from: x.authorId, text: "唔好意思，已經俾咗人", at: Date.now() },
                ],
              }
            : i,
      ),
    }));

    // 示範：對方預設已經揀好衫
    const m2 = state.matches.find((m) => m.id === match!.id)!;
    const outfits = { ...m2.outfits };
    for (const part of m2.participants) {
      if (part.userId.startsWith("demo-")) {
        outfits[part.userId] = demoPerson(part.userId).outfit;
      }
    }
    patchMatch(m2.id, (m) => ({ ...m, outfits }));
    return match.id;
  },

  /** 對方未揀之前收返自己個「有興趣」（唔罰） */
  withdrawInterest(postId: string) {
    const me = state.user.id;
    patchPost(postId, (x) => ({
      ...x,
      hadInterest: true,
      interests: x.interests.filter((i) => !(i.userId === me && i.status === "pending")),
    }));
  },

  declineInterest(postId: string, userId: string) {
    patchPost(postId, (x) => ({
      ...x,
      interests: x.interests.map((i) =>
        i.userId === userId
          ? {
              ...i,
              status: "declined",
              messages: [
                ...i.messages,
                { from: x.authorId, text: "唔好意思，已經俾咗人", at: Date.now() },
              ],
            }
          : i,
      ),
    }));
  },

  /* ---------- 配對 ---------- */

  confirmMeet(matchId: string) {
    const me = state.user.id;
    const cur = state.matches.find((x) => x.id === matchId);
    if (cur && cur.meetAt < Date.now() - 60000) throw new Error("meet time passed");
    patchMatch(matchId, (m) => ({
      ...m,
      confirmedBy: m.confirmedBy.includes(me) ? m.confirmedBy : [...m.confirmedBy, me],
    }));
    // 示範：對方即刻確認
    const m = state.matches.find((x) => x.id === matchId);
    if (m) {
      const demoIds = m.participants
        .filter((p) => p.userId.startsWith("demo-"))
        .map((p) => p.userId);
      if (demoIds.length)
        patchMatch(matchId, (x) => ({
          ...x,
          confirmedBy: Array.from(new Set([...x.confirmedBy, ...demoIds])),
        }));
    }
  },

  changeMeet(matchId: string, place: string, at: number) {
    const me = state.user.id;
    patchMatch(matchId, (m) => ({
      ...m,
      meetPlace: place,
      meetAt: at,
      askedArrival: false,
      confirmedBy: [me],
      messages: [
        ...m.messages,
        sysMsg(
          `見面改咗：${place}・${new Date(at).toLocaleTimeString("zh-HK", { hour: "numeric", minute: "2-digit" })}。等對方再撳「OK，就喺度見」先算約好。`,
        ),
      ],
    }));
  },

  sendMessage(matchId: string, text: string, from = state.user.id) {
    patchMatch(matchId, (m) => ({
      ...m,
      messages: [...m.messages, { id: uid("msg"), from, text, at: Date.now() }],
    }));
  },

  setOutfitToday(outfit: Outfit, matchId?: string) {
    set({ ...state, user: { ...state.user, outfitToday: { date: todayKey(), outfit } } });
    if (matchId)
      patchMatch(matchId, (m) => ({ ...m, outfits: { ...m.outfits, [state.user.id]: outfit } }));
  },

  arrive(matchId: string, userId = state.user.id) {
    const m0 = state.matches.find((m) => m.id === matchId);
    if (!m0 || m0.status !== "active") return;
    const name = m0.participants.find((p) => p.userId === userId)?.name ?? "對方";
    patchMatch(matchId, (m) => ({
      ...m,
      arrived: { ...m.arrived, [userId]: Date.now() },
      messages: [
        ...m.messages,
        { id: uid("msg"), from: userId, text: "我到咗", at: Date.now() },
        ...(userId === state.user.id ? [] : [sysMsg(`${name} 已經到咗`)]),
      ],
    }));
    // 全部人到齊唔會即刻完成：對話照開，等其中一個撳「交收完成」
    const m = state.matches.find((x) => x.id === matchId)!;
    if (m.participants.every((p) => m.arrived[p.userId]))
      patchMatch(matchId, (x) => ({ ...x, messages: [...x.messages, sysMsg("兩位都到咗。交收完成之後撳「交收完成」。")] }));
  },

  completeMatch(matchId: string) {
    const m = state.matches.find((x) => x.id === matchId);
    if (!m || m.status !== "active") return;
    const me = state.user;
    const isAuthor = m.authorId === me.id;
    const pts =
      m.scenario === "groupbuy"
        ? POINTS.groupbuy
        : isAuthor && m.price != null
          ? POINTS.giver
          : POINTS.taker;
    const partner = m.participants.find((p) => p.userId !== me.id)?.userId ?? "";
    const earn = canEarnPoints(me, partner, pts);
    patchMatch(matchId, (x) => ({
      ...x,
      status: "completed",
      endedAt: Date.now(),
      messages: [
        ...x.messages,
        sysMsg(
          earn > 0 ? `完成！你儲到 ${earn} 分（儲夠分可以換「置頂」）。` : "完成！（同一對人一星期內重複交易唔再計分）",
        ),
      ],
    }));
    set({
      ...state,
      user: {
        ...state.user,
        completed: state.user.completed + 1,
        points: state.user.points + earn,
        lifetimePoints: state.user.lifetimePoints + earn,
        pointLog: [...state.user.pointLog, { at: Date.now(), partnerId: partner, pts: earn }],
      },
    });
  },

  /** 多人夾單有人退出：留低其他人，未齊人就要再約過 */
  dropFromGroup(matchId: string, userId: string) {
    const m = state.matches.find((x) => x.id === matchId);
    if (!m) return;
    const name = m.participants.find((p) => p.userId === userId)?.name ?? "有人";
    patchMatch(matchId, (x) => ({
      ...x,
      participants: x.participants.filter((p) => p.userId !== userId),
      confirmedBy: [],
      messages: [...x.messages, sysMsg(`${name} 退出咗，未齊人，見面要再確認過`)],
    }));
    patchPost(m.postId, (p) => ({
      ...p,
      status: p.status === "matched" && p.leaveAt > Date.now() ? "open" : p.status,
      interests: p.interests.filter((i) => i.userId !== userId),
    }));
  },

  /** 夾單：改自己件貨價錢，其他人要重新確認 */
  repriceGroup(matchId: string, price: number, userId = state.user.id) {
    const m = state.matches.find((x) => x.id === matchId);
    if (!m) return;
    const name = m.participants.find((p) => p.userId === userId)?.name ?? "對方";
    patchPost(m.postId, (p) =>
      m.authorId === userId
        ? { ...p, fields: { ...p.fields, mine: price } }
        : { ...p, interests: p.interests.map((i) => (i.userId === userId ? { ...i, offer: price } : i)) },
    );
    patchMatch(matchId, (x) => ({
      ...x,
      confirmedBy: [userId],
      messages: [...x.messages, sysMsg(`${name} 件貨改做 $${price}，要重新確認先算約好`)],
    }));
  },

  cancelMatch(matchId: string, reason: string, opts?: { void?: boolean }) {
    const m = state.matches.find((x) => x.id === matchId);
    if (!m) return;
    const me = state.user.id;
    const now = Date.now();
    // 臨時取消：對方已經到咗而自己未到；或者去緊嘅配對過咗頭 2 分鐘、去緊嘅人仲未到
    const late = cancelIsLate(m, me, now);
    const otherWaiting =
      !m.arrived[me] && m.participants.some((p) => p.userId !== me && m.arrived[p.userId]);
    const msgs = [{ id: uid("msg"), from: me, text: reason, at: now }];
    // 多人夾單：走一個，其他人留低，重新搵人
    const leaving = m.scenario === "groupbuy" && m.authorId !== me && m.participants.length > 2;
    if (late) {
      const log = [...(state.user.lateCancelLog ?? []), now].filter((t) => now - t < 30 * DAY);
      // 第一次只係提醒，唔扣分（同伺服器一樣）
      const ded = log.length >= 2 ? Math.min(30, state.user.points) : 0;
      const days = pauseDays(log.length);
      const banned = days > 0;
      msgs.push(
        sysMsg(
          `${displayName(state.user)} ${otherWaiting ? "喺對方到咗之後取消" : m.enRouteUser === me ? "中途取消" : "喺對方去緊嘅時候取消"}，記一次臨時取消。`,
        ),
      );
      if (banned)
        msgs.push(sysMsg(`${displayName(state.user)} 30 日內第 ${log.length} 次臨時取消，暫停配對 ${days} 日。`));
      set({
        ...state,
        user: {
          ...state.user,
          points: state.user.points - ded,
          lateCancelLog: log,
          lateCancels30d: log.length,
          ...(banned
            ? {
                bannedUntil: Math.max(state.user.bannedUntil ?? 0, now + pauseMs(days)),
                noShows: state.user.noShows + 1,
                penaltyAt: now,
                penaltyNote: `30 日內第 ${log.length} 次臨時取消（系統自動暫停配對 ${days} 日）`,
              }
            : {}),
        },
      });
    } else {
      msgs.push(sysMsg("配對已取消。配對頭 2 分鐘、或者對方未到又唔係喺路上，取消唔會被罰。"));
    }
    if (leaving) {
      local.dropFromGroup(matchId, me);
      return;
    }
    patchMatch(matchId, (x) => ({
      ...x,
      status: "cancelled",
      endedAt: now,
      cancelledBy: me,
      lateCancel: late,
      messages: [...x.messages, ...msgs],
    }));
    const iAmAuthor = m.authorId === me;
    patchPost(m.postId, (p) => {
      // 出 post 嘅人臨時取消：post 唔再重新開放
      if (late && iAmAuthor)
        return { ...p, status: "cancelled", matchId: undefined, pinnedUntil: undefined };
      // 張飛／單用唔到：落架，唔好再累第二個
      if (opts?.void) return { ...p, status: "cancelled", matchId: undefined, pinnedUntil: undefined };
      if (p.leaveAt <= now) return p;
      return iAmAuthor
        ? {
            ...p,
            status: "open",
            matchId: undefined,
            interests: p.interests.map((i) =>
              i.status === "accepted"
                ? { ...i, status: "declined" as const }
                : // 之前因為配咗第二個先落選嘅，返返嚟等揀（同伺服器一樣）
                  i.status === "declined" && i.messages.at(-1)?.text === "唔好意思，已經俾咗人"
                  ? { ...i, status: "pending" as const }
                  : i,
            ),
          }
        : {
            ...p,
            status: "open",
            matchId: undefined,
            interests: p.interests.filter((i) => i.userId !== me),
          };
    });
  },

  /** 去緊嘅人到咗商場：轉做已喺場 */
  interestOnSite(postId: string): string | undefined {
    const me = state.user.id;
    const p = state.posts.find((x) => x.id === postId);
    const it = p?.interests.find((i) => i.userId === me);
    if (!p || !it || !it.enRoute || it.status !== "pending") return;
    patchPost(postId, (x) => ({
      ...x,
      interests: x.interests.map((i) =>
        i.userId === me
          ? {
              ...i,
              enRoute: false,
              etaAt: undefined,
              messages: [...i.messages, { from: me, text: "我到咗商場", at: Date.now() }],
            }
          : i,
      ),
    }));
    if (p.autoAccept && p.status === "open") return local.acceptInterest(postId, me);
  },

  /** 去緊嘅人過咗講好時間 5 分鐘都未到：取消、記冇出現、重新放出 */
  releaseLate(matchId: string): "open" | "expired" {
    const m = state.matches.find((x) => x.id === matchId);
    if (!m || m.status !== "active") throw new Error("match not active");
    if (!m.enRouteUser || !m.etaAt) throw new Error("not en route");
    if (Date.now() < m.etaAt + 5 * MIN) throw new Error("too early");
    if (!m.arrived[state.user.id]) throw new Error("reporter has not arrived");
    if (!m.confirmedBy.includes(m.enRouteUser)) throw new Error("accused not confirmed");
    const lateName = m.participants.find((pp) => pp.userId === m.enRouteUser)?.name ?? "對方";
    patchMatch(matchId, (x) => ({
      ...x,
      status: "cancelled",
      endedAt: Date.now(),
      cancelledBy: state.user.id,
      lateCancel: false,
      messages: [
        ...x.messages,
        {
          id: uid("msg"),
          from: state.user.id,
          text: "你過咗講好嘅時間都未到，我取消咗，個 post 重新放出",
          at: Date.now(),
        },
        sysMsg(`${lateName} 過咗講好嘅時間 5 分鐘都未到，記一次遲到。`),
      ],
    }));
    const p = state.posts.find((x) => x.id === m.postId);
    const status = p && p.leaveAt > Date.now() + 2 * MIN ? "open" : "expired";
    if (p) {
      patchPost(p.id, (x) => ({
        ...x,
        status,
        matchId: undefined,
        interests: x.interests.map((i) =>
          i.userId === m.enRouteUser
            ? { ...i, status: "declined" }
            : status === "open" &&
                i.status === "declined" &&
                i.messages.some((mm) => mm.text === "唔好意思，已經俾咗人")
              ? {
                  ...i,
                  status: "pending",
                  messages: [
                    ...i.messages,
                    { from: x.authorId, text: "重新放出咗，我再揀緊", at: Date.now() },
                  ],
                }
              : i,
        ),
      }));
    }
    return status;
  },

  /** 有人冇出現。第一次只係提醒，之後逐級暫停配對（同伺服器一樣） */
  reportNoShow(matchId: string, accusedId: string) {
    // 同雲端一樣：只罰確認咗見面嘅人
    const target = state.matches.find((x) => x.id === matchId);
    if (target && !target.confirmedBy.includes(accusedId)) throw new Error("accused not confirmed");
    const now = Date.now();
    const mine = accusedId === state.user.id;
    const log = mine ? [...(state.user.noShowLog ?? []), now].filter((t) => now - t < 30 * DAY) : [];
    const days = mine ? pauseDays(log.length) : 0;
    patchMatch(matchId, (m) => ({
      ...m,
      status: "noshow",
      endedAt: Date.now(),
      messages: [
        ...m.messages,
        sysMsg(
          mine
            ? days > 0
              ? `對方報告你冇出現（30 日內第 ${log.length} 次），暫停配對 ${days} 日。有誤會可以喺 48 小時內申訴。`
              : "對方報告你冇出現。第一次只係提醒；有誤會可以喺 48 小時內申訴。"
            : "已記錄對方冇出現。第一次只係提醒；佢有誤會可以申訴。",
        ),
      ],
    }));
    if (accusedId === state.user.id) {
      set({
        ...state,
        user: {
          ...state.user,
          noShows: state.user.noShows + 1,
          noShowLog: log,
          penaltyAt: now,
          penaltyNote: undefined,
          ...(days > 0 ? { bannedUntil: Math.max(state.user.bannedUntil ?? 0, now + pauseMs(days)) } : {}),
          points: log.length >= 2 ? Math.max(0, state.user.points - POINTS.noShowPenalty) : state.user.points,
        },
      });
    }
  },

  rateMatch(matchId: string, rating: "up" | "down") {
    patchMatch(matchId, (m) => ({ ...m, rated: rating }));
  },

  markRatePrompt(matchId: string) {
    patchMatch(matchId, (m) => ({ ...m, ratePromptShown: true }));
  },

  markAskedArrival(matchId: string) {
    patchMatch(matchId, (m) => ({ ...m, askedArrival: true }));
  },

  submitAppeal(text: string) {
    set({ ...state, user: { ...state.user, appeal: { text, at: Date.now(), status: "pending" } } });
  },

  redeemPin() {
    if (state.user.points < POINTS.pinCost) return false;
    set({
      ...state,
      user: {
        ...state.user,
        points: state.user.points - POINTS.pinCost,
        pinCredits: state.user.pinCredits + 1,
      },
    });
    return true;
  },

  requestVoucher() {
    if (state.user.points < POINTS.voucherCost) return false;
    set({
      ...state,
      user: {
        ...state.user,
        points: state.user.points - POINTS.voucherCost,
        voucherRequests: [...state.user.voucherRequests, { at: Date.now(), status: "pending" }],
      },
    });
    return true;
  },

  markArrivalShown(mallId: string) {
    set({
      ...state,
      user: {
        ...state.user,
        arrivalShown: { ...state.user.arrivalShown, [`${mallId}|${todayKey()}`]: true },
      },
    });
  },

  /* ---------- 示範控制 ---------- */

  demoSomeoneInterested(postId: string) {
    const p = state.posts.find((x) => x.id === postId);
    if (!p) return;
    const used = new Set(p.interests.map((i) => i.userId));
    const blocked = new Set(readLocalBlocks().map((b) => b.userId));
    const person = DEMO_PEOPLE.find((d) => !used.has(d.id) && !blocked.has(d.id));
    if (!person) return;
    const it: Interest = {
      userId: person.id,
      name: person.name,
      at: Date.now(),
      messages: [
        { from: person.id, text: "有興趣", at: Date.now() },
        { from: person.id, text: "你仲喺唔喺附近？", at: Date.now() },
      ],
      status: "pending",
    };
    patchPost(postId, (x) => ({
      ...x,
      interests: [...x.interests, it],
      viewCount: x.viewCount + 1,
    }));
    if (p.autoAccept) local.acceptInterest(postId, person.id);
  },

  demoPartnerArrives(matchId: string) {
    const m = state.matches.find((x) => x.id === matchId);
    if (!m) return;
    for (const p of m.participants)
      if (p.userId !== state.user.id && !m.arrived[p.userId]) local.arrive(matchId, p.userId);
  },

  demoPartnerReportsMe(matchId: string) {
    try {
      local.reportNoShow(matchId, state.user.id);
    } catch {
      toast("你未確認見面，對方報告都唔會罰你");
    }
  },
};

/* ================= 模式切換 ================= */

export type AahMode = "detecting" | "local" | "remote";
let mode: AahMode = "detecting";
let settings: RemoteSettings = { allowTestLocation: true, enforceGps: false, freePinTrial: true, ...DEFAULT_RULES };
let remote: Remote | null = null;
let modeListeners: Array<() => void> = [];
/** 開 app 時連唔到伺服器（冇網絡）：唔好偷偷變示範模式，亦唔好整示範 post 扮真人 */
let offline = false;
export const isOffline = () => offline;
const PREFS_KEY = "aah:prefs";
const baseUser: User = { ...freshUser(), id: state.user.id };

function loadPrefs(): LocalPrefs {
  const fromState: LocalPrefs = {
    onboarded: state.user.onboarded,
    testMallId: state.user.testMallId ?? null,
    arrivalShown: state.user.arrivalShown ?? {},
    outfitToday: state.user.outfitToday,
    matchFlags: {},
  };
  if (typeof window === "undefined") return fromState;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) return { ...fromState, ...JSON.parse(raw) };
  } catch {
    /* 用返預設 */
  }
  return fromState;
}
let prefs: LocalPrefs = loadPrefs();

function savePrefs(patch: Partial<LocalPrefs>) {
  prefs = { ...prefs, ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* 寫唔到照用記憶體 */
    }
  }
}

function setMode(m: AahMode) {
  mode = m;
  modeListeners.forEach((l) => l());
}

/**
 * 示範模式：網址加 ?demo=1 就用示範資料睇成個流程（只喺呢個分頁，唔會掂到真帳戶）；?demo=0 離開。
 */
export function isDemoForced(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("demo") === "1") window.sessionStorage.setItem("aah:demo", "1");
    if (q.get("demo") === "0") window.sessionStorage.removeItem("aah:demo");
    return window.sessionStorage.getItem("aah:demo") === "1";
  } catch {
    return false;
  }
}

async function init() {
  if (isDemoForced()) {
    setMode("local");
    return;
  }
  // supabase-js 自己會重試幾次（大約 7 秒），都唔得先當冇網絡
  const s = await detectRemote();
  if (!s) {
    offline = true;
    setMode("local");
    if (typeof window !== "undefined") window.addEventListener("online", () => window.location.reload(), { once: true });
    return;
  }
  settings = s;
  prefs = loadPrefs();
  remote = createRemote({
    get: () => state,
    set: (next) => {
      state = next;
      listeners.forEach((l) => l());
    },
    prefs: () => prefs,
    baseUser: () => baseUser,
  });
  // 先清走示範資料，再由雲端載入
  state = { user: { ...baseUser, ...prefsUser(), registered: false }, posts: [], matches: [] };
  setMode("remote");
  listeners.forEach((l) => l());
  await remote.start();
}

function prefsUser(): Partial<User> {
  return {
    onboarded: prefs.onboarded,
    testMallId: prefs.testMallId,
    arrivalShown: prefs.arrivalShown,
    outfitToday: prefs.outfitToday,
  };
}

function patchUserLocal(patch: Partial<User>) {
  state = { ...state, user: { ...state.user, ...patch } };
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined") setTimeout(() => void init(), 0);

export function getMode() {
  return mode;
}
export function getSettings() {
  return settings;
}
/** 唔支持炒飛同每日上限嘅數字（管理頁設定） */
export function getRules(): Rules {
  return settings;
}
/** 可唔可以用測試位置扮自己喺商場（示範模式、或者雲端開咗試用） */
export function testLocationAllowed(m: AahMode = mode) {
  // 審批專用帳戶（Apple／Google 審批人員）都可以用測試位置
  return m !== "remote" || settings.allowTestLocation || !!state.user.reviewTester;
}
/** 置頂而家係咪免費（示範模式、或者雲端開咗免費試用） */
export function pinIsFree(m: AahMode = mode) {
  return m !== "remote" || settings.freePinTrial;
}
export function useAahMode() {
  return useSyncExternalStore(
    (fn) => {
      modeListeners.push(fn);
      return () => {
        modeListeners = modeListeners.filter((l) => l !== fn);
      };
    },
    () => mode,
    () => mode,
  );
}

const PREF_KEYS = ["onboarded", "testMallId", "arrivalShown", "outfitToday"] as const;
const R = () => remote!;
const isRemote = () => mode === "remote" && !!remote;

/** 畫面用嘅 action（兩個模式一樣） */
export const aah = {
  get: () => state,

  /** 已讀（淨係雲端模式有意義；示範模式冇對方） */
  markRead(kind: "match" | "interest", id: string | undefined) {
    if (!id || !isRemote()) return;
    void R().markRead(kind, id);
  },
  subscribe: (fn: () => void) => local.subscribe(fn),

  updateUser(patch: Partial<User>) {
    if (!isRemote()) return local.updateUser(patch);
    const prefPatch: Partial<LocalPrefs> = {};
    for (const k of PREF_KEYS) if (k in patch) (prefPatch as any)[k] = (patch as any)[k];
    if (Object.keys(prefPatch).length) savePrefs(prefPatch);
    patchUserLocal(patch);
    void R()
      .updateProfile(patch)
      .catch((e) => console.warn("[aah] updateProfile", e));
  },

  /** Email 註冊（示範模式唔會真係建立帳戶） */
  async signUpEmail(
    email: string,
    password: string,
    nickname: string,
    phone?: string,
  ): Promise<"done" | "confirm"> {
    if (!isRemote()) {
      local.register(phone || email, nickname);
      patchUserLocal({ email });
      return "done";
    }
    return R().signUpEmail(email, password, nickname, phone);
  },
  /** SMS 驗證碼（示範模式唔會真係寄，任何 6 個數字都得） */
  async sendPhoneOtp(phone: string) {
    if (!isRemote()) return;
    await R().sendPhoneOtp(phone);
  },
  async verifyPhoneOtp(phone: string, code: string): Promise<"done" | "need_profile"> {
    if (!isRemote()) {
      if (!/^\d{6}$/.test(code)) throw new Error("invalid otp");
      return state.user.registered ? "done" : "need_profile";
    }
    return R().verifyPhoneOtp(phone, code);
  },
  async signInEmail(email: string, password: string): Promise<"done" | "need_profile"> {
    if (!isRemote()) return state.user.registered ? "done" : "need_profile";
    return R().signInEmail(email, password);
  },
  async resetPassword(email: string) {
    if (isRemote()) await R().resetPassword(email);
  },
  /** 再寄確認 email（示範模式冇嘢寄） */
  async resendConfirm(email: string) {
    if (isRemote()) await R().resendConfirm(email);
  },
  async signOut() {
    if (isRemote()) await R().signOut();
  },
  /** 刪除帳戶（示範模式只會重設示範資料） */
  async deleteAccount() {
    if (!isRemote()) return local.resetDemo();
    await R().deleteAccount();
  },
  /** 改暱稱（1–12 個字） */
  async changeNickname(nickname: string) {
    const n = nickname.trim().slice(0, 12);
    if (!n) throw new Error("nickname required");
    if (!isRemote()) {
      // 示範模式：同伺服器一樣嘅規則
      if (nicknameProblem(n))
        throw new Error(
          /數字/.test(nicknameProblem(n)!) ? "nickname has number" : "nickname reserved",
        );
      if (n === state.user.nickname) return;
      if (nextNicknameChangeAt(state.user.nicknameChangedAt, Date.now()))
        throw new Error("nickname cooldown");
      return local.updateUser({ nickname: n, nicknameChangedAt: Date.now() });
    }
    if (n === state.user.nickname) return;
    await R().updateProfile({ nickname: n });
    patchUserLocal({ nickname: n, nicknameChangedAt: Date.now() });
  },
  async completeRegistration(phone: string | null, nickname: string) {
    if (!isRemote()) return local.register(phone ?? "", nickname);
    await R().completeRegistration(phone, nickname);
  },

  resetDemo() {
    if (!isRemote()) return local.resetDemo();
    savePrefs({ arrivalShown: {}, matchFlags: {}, outfitToday: undefined });
    patchUserLocal({ arrivalShown: {}, outfitToday: undefined });
  },

  ensureDemoPosts(mall: AahMall) {
    if (!isRemote() && mode === "local" && !offline) local.ensureDemoPosts(mall);
  },
  setFeedMalls(ids: string[]) {
    if (isRemote()) R().setFeedMalls(ids);
  },
  touchPresence(mallId: string) {
    if (isRemote())
      void R()
        .touchPresence(mallId)
        .catch(() => {});
  },

  /** opts.mallRate：商場今日時租，示範模式用嚟計泊車參考價（正式版由伺服器自己查） */
  async createPost(input: Parameters<typeof local.createPost>[0], opts?: { mallRate?: number | null }): Promise<Post> {
    if (offline) throw new Error("連唔到網絡，放唔到出去。檢查下網絡再試。");
    if (!isRemote()) {
      // 示範模式都跟正式版一樣嘅上限同封頂（正式版由伺服器檢查）
      const limit = dailyLimitMessage(state.posts, state.user.id, input, settings);
      if (limit) throw new Error(limit);
      const pc = priceCheck({ ...input, hours: input.fields.hours, rate: opts?.mallRate }, settings);
      if (pc?.level === "blocked") throw new Error(`price too high ${pc.cap}`);
    }
    return isRemote() ? R().createPost(input) : local.createPost(input);
  },
  viewPost(id: string) {
    if (isRemote())
      void R()
        .viewPost(id)
        .catch(() => {});
    else local.viewPost(id);
  },
  async cancelPost(id: string) {
    return isRemote() ? R().cancelPost(id) : local.cancelPost(id);
  },
  async extendPost(id: string, minutes: number) {
    return isRemote() ? R().extendPost(id, minutes) : local.extendPost(id, minutes);
  },
  async updateCalling(id: string, calling: string, mins?: number) {
    return isRemote() ? R().updateCalling(id, calling, mins) : local.updateCalling(id, calling, mins);
  },
  async expirePost(id: string) {
    return isRemote() ? R().expirePost(id) : local.expirePost(id);
  },
  async pinPost(id: string, opts: { useCredit: boolean; extraPushed: number }) {
    return isRemote() ? R().pinPost(id, opts.useCredit) : local.pinPost(id, opts);
  },

  async expressInterest(
    postId: string,
    text: string,
    offer?: number,
    opts: InterestOpts = {},
  ): Promise<string | undefined> {
    return isRemote()
      ? R().expressInterest(postId, text, offer, opts)
      : local.expressInterest(postId, text, offer, opts);
  },
  /** 去緊嘅人到咗商場：轉做已喺場 */
  async interestOnSite(
    postId: string,
    coords?: { lat: number; lng: number },
  ): Promise<string | undefined> {
    return isRemote() ? R().interestOnSite(postId, coords) : local.interestOnSite(postId);
  },
  /** 去緊嘅人過咗時間未到：取消並重新放出 */
  async releaseLate(matchId: string): Promise<"open" | "expired"> {
    return isRemote() ? R().releaseLate(matchId) : local.releaseLate(matchId);
  },
  async acceptInterest(
    postId: string,
    userId: string,
    price?: number,
  ): Promise<string | undefined> {
    return isRemote()
      ? R().acceptInterest(postId, userId, price)
      : local.acceptInterest(postId, userId, price);
  },
  async declineInterest(postId: string, userId: string) {
    return isRemote() ? R().declineInterest(postId, userId) : local.declineInterest(postId, userId);
  },
  async withdrawInterest(postId: string) {
    return isRemote() ? R().withdrawInterest(postId) : local.withdrawInterest(postId);
  },
  /** 冇人理：自己減價（取代講價），雲端會再推俾附近嘅人 */
  async lowerPrice(postId: string, price: number) {
    if (isRemote()) return R().lowerPrice(postId, price);
    patchPost(postId, (x) => ({
      ...x,
      price,
      fields: { ...x.fields, priceDropAt: new Date().toISOString(), priceWas: x.price ?? 0 },
    }));
  },
  async setAutoAccept(postId: string, on: boolean): Promise<string | undefined> {
    return isRemote() ? R().setAutoAccept(postId, on) : local.setAutoAccept(postId, on);
  },
  /** 等緊嘅人：前面仲有幾多人（同放單嗰邊見到嘅次序一樣） */
  async queuePosition(postId: string): Promise<{ ahead: number; total: number } | null> {
    if (isRemote()) return R().queuePosition(postId);
    const p = state.posts.find((x) => x.id === postId);
    const list = sortInterests((p?.interests ?? []).filter((i) => i.status === "pending"));
    const idx = list.findIndex((i) => i.userId === state.user.id);
    return idx < 0 ? null : { ahead: idx, total: list.length };
  },

  async confirmMeet(matchId: string) {
    return isRemote() ? R().confirmMeet(matchId) : local.confirmMeet(matchId);
  },
  async repriceGroup(matchId: string, price: number) {
    return isRemote() ? R().repriceGroup(matchId, price) : local.repriceGroup(matchId, price);
  },
  async changeMeet(matchId: string, place: string, at: number) {
    return isRemote() ? R().changeMeet(matchId, place, at) : local.changeMeet(matchId, place, at);
  },
  /** 未揀之前，放單人都可以覆一句 */
  async replyInterest(postId: string, userId: string, text: string) {
    if (isRemote()) return R().replyInterest(postId, userId, text);
    patchPost(postId, (p) => ({
      ...p,
      interests: p.interests.map((i) =>
        i.userId === userId ? { ...i, messages: [...i.messages, { from: p.authorId, text, at: Date.now() }] } : i,
      ),
    }));
  },
  async sendMessage(matchId: string, text: string) {
    return isRemote() ? R().sendMessage(matchId, text) : local.sendMessage(matchId, text);
  },
  async setOutfitToday(outfit: Outfit, matchId?: string) {
    if (!isRemote()) return local.setOutfitToday(outfit, matchId);
    const outfitToday = { date: todayKey(), outfit };
    savePrefs({ outfitToday });
    patchUserLocal({ outfitToday });
    if (matchId) await R().setOutfit(matchId, outfit);
  },

  /** 我到咗（或者確認對方到咗）。回傳 all_arrived = 全部人到齊（等撳「交收完成」） */
  async arrive(
    matchId: string,
    opts: { userId?: string; coords?: { lat: number; lng: number } } = {},
  ): Promise<"completed" | "all_arrived" | "waiting"> {
    const me = state.user.id;
    if (isRemote()) {
      return opts.userId && opts.userId !== me
        ? R().confirmPartnerMet(matchId, opts.userId)
        : R().arrive(matchId, opts.coords);
    }
    local.arrive(matchId, opts.userId ?? me);
    const m = state.matches.find((x) => x.id === matchId);
    if (m?.status === "completed") return "completed";
    return m && m.participants.every((p) => m.arrived[p.userId]) ? "all_arrived" : "waiting";
  },
  /** 成功交收紀錄（印花、慳咗幾多） */
  async myDone(): Promise<DoneRow[]> {
    if (isRemote()) return R().myDone();
    const me = state.user.id;
    return state.matches
      .filter((m) => m.status === "completed" && m.participants.some((p) => p.userId === me))
      .map((m) => {
        const p = state.posts.find((x) => x.id === m.postId);
        return {
          id: m.id,
          scenario: m.scenario,
          mallId: m.mallId,
          mallName: m.mallName,
          price: m.price,
          mine: m.authorId === me,
          at: m.endedAt ?? m.createdAt,
          partners: m.participants.map((x) => x.userId).filter((id) => id !== me),
          fields: p?.fields ?? {},
          direction: p?.direction ?? "have",
        };
      });
  },
  /** 交收完成：任何一方撳就完成配對 */
  async completeHandover(matchId: string) {
    if (isRemote()) return R().completeHandover(matchId);
    local.completeMatch(matchId);
  },
  async cancelMatch(matchId: string, reason: string, opts?: { void?: boolean }) {
    return isRemote() ? R().cancelMatch(matchId, reason, opts) : local.cancelMatch(matchId, reason, opts);
  },
  async reportNoShow(matchId: string, accusedId: string) {
    return isRemote()
      ? R().reportNoShow(matchId, accusedId)
      : local.reportNoShow(matchId, accusedId);
  },
  /**
   * 舉報用戶（連住配對或者 post），之後自動封鎖對方：
   * 雙方唔會再見到對方 post、唔可以再互動；進行中配對即刻取消（唔罰）
   */
  /** 話我哋知（示範模式唔會真係傳出去） */
  async sendFeedback(text: string, page: string) {
    if (isRemote()) return R().sendFeedback(text, page);
    if (text.trim().length < 2) throw new Error("feedback too short");
  },
  async report(opts: {
    accusedId: string;
    kind: string;
    note?: string;
    matchId?: string;
    postId?: string;
    block?: boolean;
  }) {
    if (isRemote()) {
      await R().report(opts);
      if (opts.block !== false) await R().blockUser(opts.accusedId);
      return;
    }
    if (opts.block !== false) localBlock(opts.accusedId);
  },
  /** 封鎖用戶 */
  async blockUser(userId: string) {
    if (isRemote()) return R().blockUser(userId);
    localBlock(userId);
  },
  async unblockUser(userId: string) {
    if (isRemote()) return R().unblockUser(userId);
    writeLocalBlocks(readLocalBlocks().filter((b) => b.userId !== userId));
    // 示範：重新載入，佢啲嘢即刻返嚟
    if (typeof window !== "undefined") setTimeout(() => window.location.reload(), 700);
  },
  /** 我封鎖咗邊個 */
  async myBlocks(): Promise<{ userId: string; nickname: string }[]> {
    if (isRemote()) return R().myBlocks();
    return readLocalBlocks();
  },
  async rateMatch(matchId: string, rating: "up" | "down") {
    return isRemote() ? R().rateMatch(matchId, rating) : local.rateMatch(matchId, rating);
  },
  markRatePrompt(matchId: string) {
    if (!isRemote()) return local.markRatePrompt(matchId);
    savePrefs({
      matchFlags: {
        ...prefs.matchFlags,
        [matchId]: { ...prefs.matchFlags[matchId], ratePromptShown: true },
      },
    });
    state = {
      ...state,
      matches: state.matches.map((m) => (m.id === matchId ? { ...m, ratePromptShown: true } : m)),
    };
    listeners.forEach((l) => l());
  },
  markAskedArrival(matchId: string) {
    if (!isRemote()) return local.markAskedArrival(matchId);
    savePrefs({
      matchFlags: {
        ...prefs.matchFlags,
        [matchId]: { ...prefs.matchFlags[matchId], askedArrival: true },
      },
    });
  },

  async submitAppeal(text: string) {
    return isRemote() ? R().submitAppeal(text) : local.submitAppeal(text);
  },
  async redeemPin() {
    if (isRemote()) return R().redeemPin();
    if (!local.redeemPin()) throw new Error("not enough points");
  },
  async requestVoucher() {
    if (isRemote()) return R().requestVoucher();
    if (!local.requestVoucher()) throw new Error("not enough points");
  },
  markArrivalShown(mallId: string) {
    if (!isRemote()) return local.markArrivalShown(mallId);
    const arrivalShown = { ...prefs.arrivalShown, [`${mallId}|${todayKey()}`]: true as const };
    savePrefs({ arrivalShown });
    patchUserLocal({ arrivalShown });
  },

  // 示範控制（只喺示範模式）
  demoSomeoneInterested: (postId: string) => local.demoSomeoneInterested(postId),
  demoPartnerArrives: (matchId: string) => local.demoPartnerArrives(matchId),
  demoPartnerReportsMe: (matchId: string) => local.demoPartnerReportsMe(matchId),
};

export { aahErrorText } from "./remote";

/** 回傳成個 state（參照穩定）；要篩選就喺 component 用 useMemo */
// 示範模式嘅封鎖名單（淨係存喺呢部機）
const LOCAL_BLOCKS_KEY = "aah:blocks";
function readLocalBlocks(): { userId: string; nickname: string }[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_BLOCKS_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function writeLocalBlocks(list: { userId: string; nickname: string }[]) {
  try {
    localStorage.setItem(LOCAL_BLOCKS_KEY, JSON.stringify(list));
  } catch {
    /* 私密瀏覽：唔記得都冇問題 */
  }
}
function localBlock(userId: string) {
  const name =
    state.posts.find((p) => p.authorId === userId)?.authorName ??
    state.matches.flatMap((m) => m.participants).find((p) => p.userId === userId)?.name ??
    "用戶";
  const list = readLocalBlocks().filter((b) => b.userId !== userId);
  writeLocalBlocks([{ userId, nickname: name }, ...list]);
  for (const m of state.matches) {
    if (m.status === "active" && m.participants.some((p) => p.userId === userId))
      local.cancelMatch(m.id, "配對已取消。");
  }
  state = {
    ...state,
    posts: state.posts
      .filter((p) => !(p.authorId === userId && p.status === "open"))
      // 對方喺我 post 嘅有興趣都清走
      .map((p) => ({ ...p, interests: p.interests.filter((i) => !(i.userId === userId && i.status === "pending")) })),
  };
  listeners.forEach((l) => l());
}

/**
 * 開住傾偈／等回覆嘅畫面就叫呢個：每 3 秒輕輕查一次有冇新訊息或者狀態變咗，
 * 唔使等 realtime（iPhone app 入面 realtime 有時會靜靜雞斷咗）。
 */
export function useAahLive(kind: "match" | "post", id: string | undefined, enabled: boolean) {
  const m = useAahMode();
  useEffect(() => {
    if (!enabled || !id || m !== "remote" || !remote) return;
    return remote.watch(kind, id);
  }, [kind, id, enabled, m]);
}

export function useAahState() {
  return useSyncExternalStore(aah.subscribe, aah.get, aah.get);
}

export function dailyDiningCount(posts: Post[], userId: string) {
  const today = todayKey();
  return posts.filter(
    (p) => p.authorId === userId && p.scenario === "dining" && todayKey(p.createdAt) === today,
  ).length;
}

export function pinnedCountInMall(posts: Post[], mallId: string, now = Date.now()) {
  return posts.filter(
    (p) => p.mallId === mallId && p.status === "open" && (p.pinnedUntil ?? 0) > now,
  ).length;
}

export function nextPinFreeAt(posts: Post[], mallId: string, now = Date.now()) {
  const ends = posts
    .filter((p) => p.mallId === mallId && p.status === "open" && (p.pinnedUntil ?? 0) > now)
    .map((p) => p.pinnedUntil!);
  return ends.length ? Math.min(...ends) : now;
}
