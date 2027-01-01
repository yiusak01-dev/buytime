// Parse Hong Kong mall parking-rule strings and compute earned hours.
//
// Supported formats (from v_malls_active_rules.cond_wd / cond_we):
//   - "$200=1hr | $400=2hr"
//   - "$200=1hr / $400=2hr"
//   - "$200=1hr, $400=2hr"
//   - "單一$300=3hr"
//   - "每$100=1hr（最多5hr）"
//   - "每 $100 = 1hr (最多 5hr)"

export type ParkingRuleResult = {
  hours: number;
  minThreshold: number; // amount needed to earn any hours (0 if unknown)
  belowThreshold: boolean;
  /** 食肆單額外加咗幾多個鐘（冇就 0） */
  extraHours: number;
};

const EMPTY: ParkingRuleResult = {
  hours: 0,
  minThreshold: 0,
  belowThreshold: false,
  extraHours: 0,
};

function parseMaxHours(s: string): number | null {
  const m = s.match(/最多\s*(\d+(?:\.\d+)?)\s*hr/i);
  return m ? Number(m[1]) : null;
}

/** 領展等商場：「食肆單額外+2hr」= 食肆單達到門檻再加幾多個鐘；冇呢條規則就 null */
export function diningExtraHours(cond: string | null | undefined): number | null {
  const m = cond ? /食肆單?\s*額外\s*\+?\s*(\d+(?:\.\d+)?)\s*hr/i.exec(cond) : null;
  return m ? Number(m[1]) : null;
}

/** 一級「$X=Nhr」換泊條件；needsDining = 呢級要包括食肆（餐廳）單先得，例如「$400=2hr（須包括食肆單）」 */
type Tier = { threshold: number; hours: number; needsDining: boolean };

const NEEDS_DINING = /(須|需|要|必須|其中一張)[^|｜/／,，;；\n]{0,8}(食肆|餐飲|餐廳)/;

/** 級數前面寫住時間或者食肆限制 */
const LIMITED_BEFORE = /\d{1,2}(?::\d{2})?\s*(?:pm|am)?\s*後|食肆|餐飲/i;

/** 「$200級只限16:00後入車」：呢級要睇入車時間，唔當人人用得 */
function limitedTier(text: string, t: { threshold: number }): boolean {
  return new RegExp(`\\$\\s*${t.threshold}\\s*級只限\\s*\\d{1,2}:\\d{2}\\s*後`).test(text);
}

/**
 * 星期五：剷走「只限一至四」嗰級。
 * 兩種寫法：「$600級只限一至四」（講金額）、「1hr級只限星期一至四」（講鐘數，可能寫喺假日欄）。
 */
export function dropMonThuTiers(cond: string, notes: string): string {
  const byAmount = [...notes.matchAll(/\$\s*(\d+)\s*級只限\s*(?:星期|週|周)?一至四/g)].map((m) =>
    Number(m[1]),
  );
  const byHours = [
    ...notes.matchAll(/(\d+(?:\.\d+)?)\s*hr\s*級只限\s*(?:星期|週|周)?一至四/gi),
  ].map((m) => Number(m[1]));
  if (!byAmount.length && !byHours.length) return cond;
  return cond
    .replace(/\$\s*(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)\s*hr/gi, (all, amt, hrs) =>
      byAmount.includes(Number(amt)) || byHours.includes(Number(hrs)) ? "" : all,
    )
    .replace(/(?:\s*[|｜]\s*){2,}/g, " | ")
    .replace(/^\s*[|｜]\s*|\s*[|｜]\s*(?=（|$)/g, "");
}

function parseTiers(text: string): Tier[] {
  const tierRegex = /\$?\s*(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)\s*hr/gi;
  const found: { threshold: number; hours: number; end: number; start: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = tierRegex.exec(text)) !== null) {
    found.push({
      threshold: Number(m[1]),
      hours: Number(m[2]),
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return found
    .filter((t) => {
      // 有時間／食肆限制嘅級（例如「18:00後$200=4hr」「食肆單11:00-17:00 $100=1hr／$200=2hr」）唔係人人用得，唔計入基本規則
      const pre =
        text
          .slice(0, t.start)
          .split(/[|｜;；\n（(]/)
          .pop() ?? "";
      return !LIMITED_BEFORE.test(pre) && !limitedTier(text, t);
    })
    .map((t) => {
      const i = found.indexOf(t);
      // 只睇呢級後面、下一個分隔符號（| / , ; 換行）之前嘅字
      const after = text.slice(t.end, i + 1 < found.length ? found[i + 1].start : undefined);
      const seg = after.split(/[|｜/／,，;；\n]/)[0] ?? "";
      return { threshold: t.threshold, hours: t.hours, needsDining: NEEDS_DINING.test(seg) };
    });
}

/** 有冇某一級要包括食肆單（例如新港城中心 $400=2hr 要有餐飲單） */
export function hasDiningTier(cond: string | null | undefined): boolean {
  return !!cond && parseTiers(String(cond)).some((t) => t.needsDining);
}

/** 最低一級要包括食肆單嘅條件，例如 { threshold: 400, hours: 2 }；冇就 null */
export function firstDiningTier(
  cond: string | null | undefined,
): { threshold: number; hours: number } | null {
  if (!cond) return null;
  const t = parseTiers(String(cond))
    .filter((x) => x.needsDining)
    .sort((a, b) => a.threshold - b.threshold)[0];
  return t ? { threshold: t.threshold, hours: t.hours } : null;
}

export function calcParkingHours(
  cond: string | null | undefined,
  amount: number,
  opts: { dining?: boolean } = {},
): ParkingRuleResult {
  const base = calcBaseHours(cond, amount, opts.dining);
  const extra = opts.dining ? diningExtraHours(cond) : null;
  if (!extra || base.belowThreshold || base.hours <= 0) return base;
  const maxHours = parseMaxHours(String(cond));
  const total = maxHours != null ? Math.min(base.hours + extra, maxHours) : base.hours + extra;
  return { ...base, hours: total, extraHours: total - base.hours };
}

function calcBaseHours(
  cond: string | null | undefined,
  amount: number,
  dining?: boolean,
): ParkingRuleResult {
  if (!cond || !amount || amount <= 0) return EMPTY;
  const text = String(cond).trim();
  const maxHours = parseMaxHours(text);

  // Per-unit pattern: "每$100=1hr" (with optional "最多Xhr")
  const perUnit = text.match(/每\s*\$?\s*(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)\s*hr/i);
  if (perUnit) {
    const unit = Number(perUnit[1]);
    const perHours = Number(perUnit[2]);
    if (unit <= 0) return EMPTY;
    if (amount < unit) {
      return { hours: 0, minThreshold: unit, belowThreshold: true, extraHours: 0 };
    }
    let h = Math.floor(amount / unit) * perHours;
    if (maxHours != null) h = Math.min(h, maxHours);
    return { hours: h, minThreshold: unit, belowThreshold: false, extraHours: 0 };
  }

  // Tier pattern: collect all "$THRESHOLD=Nhr" occurrences.
  // 明確話冇食肆單（dining === false）就唔計要食肆單嗰幾級
  const tiers = parseTiers(text).filter((t) => dining !== false || !t.needsDining);
  if (tiers.length === 0) return EMPTY;
  tiers.sort((a, b) => a.threshold - b.threshold);
  const minThreshold = tiers[0].threshold;
  if (amount < minThreshold) {
    return { hours: 0, minThreshold, belowThreshold: true, extraHours: 0 };
  }
  // pick highest tier where amount >= threshold
  let best = 0;
  for (const t of tiers) {
    if (amount >= t.threshold) best = t.hours;
  }
  if (maxHours != null) best = Math.min(best, maxHours);
  return { hours: best, minThreshold, belowThreshold: false, extraHours: 0 };
}

export type MallParkingRule = {
  minSpendPerHour: number;
  maxParkingHours: number;
};

const DEFAULT_MAX_HOURS = 3;
const DEFAULT_MIN_SPEND = 50;

// Derive "每 X 元 = 1 小時" + 上限, from a mall rule string like
// "每$100=1hr（最多5hr）" or "$200=1hr / $400=2hr".
export function deriveMallRule(cond: string | null | undefined): MallParkingRule {
  const text = String(cond ?? "").trim();
  if (!text) return { minSpendPerHour: DEFAULT_MIN_SPEND, maxParkingHours: DEFAULT_MAX_HOURS };
  const maxHours = parseMaxHours(text);

  const perUnit = text.match(/每\s*\$?\s*(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)\s*hr/i);
  if (perUnit) {
    const unit = Number(perUnit[1]);
    const perHours = Number(perUnit[2]) || 1;
    return {
      minSpendPerHour: perHours > 0 ? unit / perHours : unit,
      maxParkingHours: maxHours ?? DEFAULT_MAX_HOURS,
    };
  }

  const tierRegex = /\$?\s*(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)\s*hr/gi;
  const tiers: { threshold: number; hours: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = tierRegex.exec(text)) !== null) {
    tiers.push({ threshold: Number(m[1]), hours: Number(m[2]) });
  }
  if (tiers.length === 0) {
    return { minSpendPerHour: DEFAULT_MIN_SPEND, maxParkingHours: maxHours ?? DEFAULT_MAX_HOURS };
  }
  tiers.sort((a, b) => a.threshold - b.threshold);
  const first = tiers[0];
  const topHours = Math.max(...tiers.map((t) => t.hours));
  return {
    minSpendPerHour: first.hours > 0 ? first.threshold / first.hours : first.threshold,
    maxParkingHours: maxHours ?? topHours ?? DEFAULT_MAX_HOURS,
  };
}
