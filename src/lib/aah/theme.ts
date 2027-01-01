import type { ScenarioId } from "./types";

/** 跟品牌：深綠、黃、暖白，去到邊頁都同一套色 */
export const INK = "#10352A";
export const MUTED = "#4C6459";
export const GROUND = "#FBF6EA";
export const LINE = "#E2DDCB";
export const DIVIDER = "#EFE9D8";
export const LIVE = "#14704F";
export const LIVE_TEXT = "#14704F";

export type Verb = "find" | "give" | "join";

export const VERBS: Record<
  Verb,
  {
    word: string;
    sub: string;
    soft: string;
    /** 成個版面嘅底色 */
    page: string;
    strong: string;
    text: string;
    to: "/" | "/give" | "/join";
  }
> = {
  find: {
    page: "#FBF6EA",
    word: "搵",
    sub: "我想要",
    soft: "#FEE64E",
    strong: "#094E3C",
    text: "#10352A",
    to: "/",
  },
  give: {
    page: "#FBF6EA",
    word: "放",
    sub: "我有，放出去",
    soft: "#FEE64E",
    strong: "#094E3C",
    text: "#10352A",
    to: "/give",
  },
  join: {
    page: "#FBF6EA",
    word: "夾",
    sub: "搵人一齊買",
    soft: "#FEE64E",
    strong: "#094E3C",
    text: "#10352A",
    to: "/join",
  },
};

/** 類別：靠圖示同顏色分，唔用 emoji */
export const CAT_STYLE: Record<
  ScenarioId,
  { name: string; short: string; bg: string; fg: string }
> = {
  parking: { name: "泊車單", short: "泊車單", bg: "#094E3C", fg: "#FFFFFF" },
  dining: { name: "餐廳排隊飛", short: "排隊飛", bg: "#FEE64E", fg: "#10352A" },
  offer: { name: "優惠券", short: "優惠券", bg: "#BFE3D0", fg: "#10352A" },
  groupbuy: { name: "夾單", short: "夾單", bg: "#FDB801", fg: "#10352A" },
};

/** 「搵」入面嘅類別（「夾」頁已經併入嚟：夾單係其中一個類別） */
export const FIND_SCENARIOS: ScenarioId[] = ["parking", "dining", "offer", "groupbuy"];

/** 第一次用嘅人未必知咩係泊車單：喺有位嘅地方講一次 */
export const PARKING_EXPLAIN = "商場消費單，夠數可以換免費泊車";

/** 未登記睇得幾多個 */
export const FREE_LIMIT = 3;
