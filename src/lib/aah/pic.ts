/**
 * 影單／影券：純粹一張相，唔會自動讀字，唔會上載。
 * 縮細咗留喺用戶部機，俾佢自己對返；一日後自動刪走。
 */
const KEY = "aah:pics:v1";
const TTL = 24 * 3600_000;
type Pic = { id: string; at: number; url: string };

function load(): Pic[] {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Pic[];
    const live = all.filter((p) => Date.now() - p.at < TTL);
    if (live.length !== all.length) save(live);
    return live;
  } catch {
    return [];
  }
}
function save(list: Pic[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    /* 部機冇位就算，唔影響放單 */
  }
}

/** 記住呢張 post 嘅相（最多留 4 張） */
export function keepPic(id: string, url: string) {
  save([{ id, at: Date.now(), url }, ...load().filter((p) => p.id !== id)].slice(0, 4));
}
export const picOf = (id: string): string | null => load().find((p) => p.id === id)?.url ?? null;
export const clearPics = () => save([]);

/** 縮細到最長 1000px 嘅 JPEG */
export async function shrinkPic(file: File): Promise<string> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  } finally {
    URL.revokeObjectURL(src);
  }
}
