import type { Direction, PayMethod, ScenarioId } from "./types";

export type FieldDef = {
  key: string;
  label: string;
  type: "number" | "text" | "choice";
  /** type = choice 嘅選項 */
  options?: string[];
  placeholder?: string;
  suffix?: string;
  required?: boolean;
  /** 只喺某個方向顯示 */
  onlyFor?: Direction[];
  /** 只喺商場有食肆單規則（額外加鐘，或者某一級要包括食肆單）先顯示 */
  onlyIfDiningRule?: boolean;
  /** 金額可以有小數（例如收據 $627.6） */
  decimal?: boolean;
};

export type ScenarioDef = {
  id: ScenarioId;
  label: string;
  emoji: string;
  /** 卡片色帶 / 標籤顏色 */
  color: string;
  soft: string;
  directions: Direction[];
  /** 舖頭欄位標題；null = 唔使揀舖頭（泊車固定停車場） */
  shopLabel: string | null;
  shopSuggestions: string[];
  fields: FieldDef[];
  /** 夾單唔使價錢 */
  hasPrice: boolean;
  /** 時間欄位問乜 */
  timeQuestion: string;
  meetPlaces: string[];
  /** 見面點完成 */
  handoverHint: string;
  /** 交收前要知：有嘢俾人嗰個（giver）同接收嗰個（taker）各自要留意嘅規則 */
  tips: { giver: string[]; taker: string[] };
  /** 置頂推唔推附近商場 */
  pushNearby: boolean;
};

export const SCENARIOS: Record<ScenarioId, ScenarioDef> = {
  parking: {
    id: "parking",
    label: "泊車單",
    emoji: "🚗",
    color: "#094E3C",
    soft: "#CFE6DA",
    directions: ["have", "want"],
    shopLabel: null,
    shopSuggestions: [],
    fields: [
      {
        key: "receiptAmount",
        label: "張單幾多錢",
        type: "number",
        placeholder: "例如 520 或 627.6",
        suffix: "元",
        required: true,
        onlyFor: ["have"],
        decimal: true,
      },
      {
        key: "receiptCount",
        label: "幾多張單？",
        type: "choice",
        options: ["1 張", "2 張", "3 張或以上"],
        required: true,
        onlyFor: ["have"],
      },
      {
        key: "receiptType",
        label: "單據類型",
        type: "choice",
        options: ["紙單", "電子單"],
        required: true,
        onlyFor: ["have"],
      },
      {
        key: "receiptCategory",
        label: "入面有冇餐廳單？",
        type: "choice",
        options: ["有食肆單", "冇食肆單"],
        required: true,
        onlyFor: ["have"],
        onlyIfDiningRule: true,
      },
      {
        key: "hours",
        label: "想要幾多個鐘",
        type: "number",
        placeholder: "例如 2",
        suffix: "個鐘",
        required: true,
        onlyFor: ["want"],
      },
    ],
    hasPrice: true,
    timeQuestion: "你大約幾點離開商場？",
    meetPlaces: ["詢問處／換泊車處", "停車場繳費處", "商場正門"],
    handoverHint: "一齊去換，張單唔使交俾對方",
    tips: {
      giver: [
        "條款日日會改，放之前睇清楚",
        "寫明係紙單定電子單",
        "要今日、呢個商場嘅單",
        "換過泊車嘅單唔好再放",
        "入咗自己會員帳戶嘅消費，通常轉唔到",
        "底單有卡號同簽名，唔好交俾人",
      ],
      taker: [
        "睇清楚：呢個商場、今日嘅單",
        "問清楚紙單定電子單、幾多張",
        "預時間喺離場前換",
        "換到先俾錢，張單還返佢",
      ],
    },
    pushNearby: false,
  },
  dining: {
    id: "dining",
    label: "餐廳排隊飛",
    emoji: "🍜",
    color: "#7A5A00",
    soft: "#FEE64E",
    directions: ["have"],
    shopLabel: "邊間餐廳？",
    shopSuggestions: ["鼎泰豐", "添好運", "譚仔三哥", "大家樂", "美心皇宮", "一蘭"],
    fields: [
      { key: "queueNo", label: "飛號", type: "text", placeholder: "例如 A038", required: true },
      {
        key: "partySize",
        label: "幾多位",
        type: "number",
        placeholder: "例如 2",
        suffix: "位",
        required: true,
      },
      { key: "calling", label: "而家叫到幾號", type: "text", placeholder: "例如 A021" },
    ],
    hasPrice: true,
    timeQuestion: "預計幾點叫到號？",
    meetPlaces: ["餐廳門口", "商場正門"],
    handoverHint: "喺餐廳門口交飛，對清楚飛號同人數",
    tips: {
      giver: [
        "有啲餐廳唔准轉飛，放之前問清楚",
        "綁咗電話嘅飛通常轉唔到",
        "過咗號會作廢",
        "多謝金唔係賣飛，太高會放唔到",
      ],
      taker: ["人數要同張飛一樣", "睇住叫到幾號", "攞到飛唔等於即刻有位", "餐廳有權唔收轉讓嘅飛"],
    },
    pushNearby: true,
  },
  offer: {
    id: "offer",
    label: "優惠券",
    emoji: "🎟",
    color: "#14704F",
    soft: "#BFE3D0",
    directions: ["have", "want"],
    shopLabel: "邊間舖？",
    shopSuggestions: ["百佳", "惠康", "屈臣氏", "萬寧", "UNIQLO", "H&M"],
    fields: [
      {
        key: "title",
        label: "券面寫咩",
        type: "text",
        placeholder: "例如 $50 現金券",
        required: true,
      },
      {
        key: "faceValue",
        label: "面值（冇就留空）",
        type: "number",
        placeholder: "例如 50",
        suffix: "元",
        onlyFor: ["have"],
        decimal: true,
      },
    ],
    hasPrice: true,
    timeQuestion: "你大約幾點離開商場？",
    meetPlaces: ["舖頭門口", "商場正門"],
    handoverHint: "交券或者俾對方掃碼",
    tips: {
      giver: [
        "睇清楚有效期同分店",
        "綁咗會員嘅電子券通常轉唔到",
        "確認未用過",
        "唔好寫兌換碼，見面先俾人睇",
      ],
      taker: ["睇清楚有效期同限制", "即場試到用得先俾錢", "對方預先俾碼你睇，可能已經用咗"],
    },
    pushNearby: true,
  },
  groupbuy: {
    id: "groupbuy",
    label: "夾單",
    emoji: "🛍",
    color: "#8A5200",
    soft: "#FFDF9A",
    directions: ["join"],
    shopLabel: "邊間舖？",
    shopSuggestions: ["Nike", "adidas", "UNIQLO", "H&M", "ZARA", "GU"],
    fields: [
      {
        key: "deal",
        label: "舖頭做緊咩",
        type: "text",
        placeholder: "例如 第二件半價",
        required: true,
      },
      { key: "note", label: "想買咩（可以唔填）", type: "text", placeholder: "例如 波鞋" },
    ],
    hasPrice: false,
    timeQuestion: "你大約幾點離開商場？",
    meetPlaces: ["舖頭門口", "商場正門"],
    handoverHint: "見面一齊去收銀處，錢點分你哋自己傾",
    tips: {
      giver: ["條件以舖頭為準", "寫明想買咩、點樣分", "講好點夾先埋單"],
      taker: ["條件以舖頭為準", "講清楚想買咩、點樣分", "講好點夾先埋單"],
    },
    pushNearby: true,
  },
};

export const SCENARIO_LIST: ScenarioId[] = ["parking", "dining", "offer", "groupbuy"];

export const GROUPBUY_DEALS = ["買一送一", "第二件半價", "買二送一", "滿額減"];

export const DIRECTION_LABEL: Record<Direction, string> = {
  have: "有人放",
  want: "有人想要",
  join: "搵人夾",
};

export const PAY_METHODS: { id: PayMethod; label: string }[] = [
  { id: "cash", label: "現金" },
  { id: "payme", label: "PayMe" },
  { id: "fps", label: "轉數快" },
  { id: "octopus", label: "八達通" },
  { id: "alipay", label: "支付寶HK" },
  { id: "wechat", label: "WeChat Pay" },
];

export function payLabel(ids: PayMethod[]) {
  return ids.map((id) => PAY_METHODS.find((p) => p.id === id)?.label ?? id).join("／");
}

/** 卡片上嗰行關鍵資料 */
export function keyInfo(
  s: ScenarioId,
  dir: Direction,
  f: Record<string, string | number>,
  needCount?: number,
): string {
  switch (s) {
    case "parking":
      return dir === "have"
        ? `${f.hours ? `可換 ${f.hours} 個鐘` : `消費 $${f.receiptAmount}`}${f.receiptCount && f.receiptCount !== "1 張" ? `・${f.receiptCount}單` : ""}${hasDiningReceipt(f) ? "・有食肆單" : ""}${f.receiptType ? `・${f.receiptType}` : ""}`
        : `要 ${f.hours} 個鐘`;
    case "dining":
      return `${f.queueNo}・${f.partySize} 位${f.calling ? `・餐廳叫緊 ${f.calling}` : ""}`;
    case "offer":
      return String(f.title ?? "");
    case "groupbuy":
      return `${f.deal}${f.note ? `・${f.note}` : ""}${needCount ? `・仲要 ${needCount} 人` : ""}`;
  }
}

/** 泊車收據入面有冇食肆單（「食肆單」係舊寫法） */
export function hasDiningReceipt(f: Record<string, string | number | undefined>): boolean {
  return f.receiptCategory === "有食肆單" || f.receiptCategory === "食肆單";
}

/** 計鐘用：有食肆單 → true；講明冇 → false；冇揀 → undefined（唔知就照計要食肆單嗰級） */
export function diningFlag(f: Record<string, string | number | undefined>): boolean | undefined {
  if (hasDiningReceipt(f)) return true;
  if (f.receiptCategory === "冇食肆單") return false;
  return undefined;
}

/** 金額輸入：淨係收數字同一個小數點，最多兩個位小數 */
export function cleanMoneyInput(v: string, maxInt = 6): string {
  const s = v.replace(/[^\d.]/g, "");
  const dot = s.indexOf(".");
  if (dot < 0) return s.slice(0, maxInt);
  return `${s.slice(0, dot).slice(0, maxInt)}.${s
    .slice(dot + 1)
    .replace(/\./g, "")
    .slice(0, 2)}`;
}

/**
 * 幾張單加埋計嘅提醒（唔阻止出 post，只係提醒）：
 * 唔係個個商場收合併單，好多最多 2 張，3 張或以上好少見。
 */
/** 由「支援拼單」資料讀出最多幾多張：❌ 不可拼單 = 1；「最多2張」= 2；未知 = null */
export function maxReceipts(stacking: string | null | undefined): number | null {
  if (!stacking || stacking.includes("待確認")) return null;
  if (/❌|不可|唔可以|不接受/.test(stacking)) return 1;
  const m = /最多\s*(\d+)\s*張/.exec(stacking);
  return m ? Number(m[1]) : null;
}

/** 夾單規則：最多幾張、每張最少幾錢（例如「✅ 最多2張 (唔同商戶，每張≥$100)」） */
export function stackRule(stacking: string | null | undefined): {
  max: number | null;
  minEach: number | null;
  known: boolean;
} {
  const max = maxReceipts(stacking);
  const each = stacking ? /每張\s*[≥>=]+\s*\$?\s*(\d+)/.exec(stacking) : null;
  return { max, minEach: each ? Number(each[1]) : null, known: max != null };
}

export function receiptCountNote(
  count: string | number | undefined,
  role: "giver" | "taker",
  stacking?: string | null,
): string | null {
  const n = count === "2 張" ? 2 : count === "3 張或以上" ? 3 : 1;
  if (n === 1) return null;
  const max = maxReceipts(stacking);
  const ask = role === "giver" ? "放之前問清楚商場。" : "去換之前問清楚商場。";
  if (max === 1) return `${count}單加埋計；呢個商場好似唔收，${ask}`;
  if (max != null && n > max) return `${count}單加埋計；呢個商場最多收 ${max} 張，${ask}`;
  if (max != null) return `${count}單加埋計；呢個商場最多收 ${max} 張。`;
  return `${count}單加埋計；唔係個個商場收，${ask}`;
}

/** 呢個 post 嘅作者係「俾嘢」定「接收」嗰個 */
export function authorRole(direction: Direction): "giver" | "taker" {
  return direction === "want" ? "taker" : "giver";
}
