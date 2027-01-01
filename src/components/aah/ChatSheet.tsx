import { DangerHint } from "./DangerHint";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { BottomSheet } from "./ui";
import { cn } from "@/lib/utils";

export type ChatMsg = { id?: string; from: string; text: string; at: number };

/** 系統訊息入面嘅舊掣名（伺服器仲用緊，舊版 app 要靠佢）→ 新版叫法 */
function plain(t: string): string {
  return t
    .replace("「OK，就喺度見」", "「約實」")
    .replace("交收完成之後撳「交收完成」", "搞掂就撳下面黃色掣");
}

/** 底部一行：最新一句＋「傳訊息」，有新嘢就有紅點 */
export function ChatRow({
  messages,
  meId,
  nameOf,
  unread,
  onOpen,
}: {
  messages: ChatMsg[];
  meId: string;
  nameOf: (id: string) => string;
  unread: boolean;
  onOpen: () => void;
}) {
  const last = messages.filter((m) => m.from !== "system").at(-1);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="chat-row"
      className={cn(
        "w-full h-[52px] rounded-[18px] flex items-center gap-3 px-4 text-left text-[16px]",
        unread ? "bg-[#FFF2A8]" : "bg-[#EFF5F1]",
      )}
    >
      <span className="relative shrink-0">
        <MessageCircle className="w-6 h-6 text-[#094E3C]" fill="#094E3C" />
        {unread && (
          <span
            className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[#D63A1E] ring-2 ring-white"
            aria-label="新訊息"
          />
        )}
      </span>
      <span className={cn("flex-1 min-w-0 truncate", unread && "font-black")}>
        {last
          ? `${last.from === meId ? "你" : nameOf(last.from)}：${last.text}`
          : "講聲你喺邊、著咩"}
      </span>
      <span className="font-bold text-[#14704F] shrink-0">傳訊息</span>
    </button>
  );
}

export function ChatSheet({
  open,
  onClose,
  title,
  messages,
  meId,
  nameOf,
  group,
  isRead,
  presets,
  onSend,
  note,
  scenario,
  onReport,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  messages: ChatMsg[];
  meId: string;
  nameOf: (id: string) => string;
  group?: boolean;
  isRead: (at: number) => boolean;
  presets: string[];
  /** 唔俾就係淨係睇得（已經完結） */
  onSend?: (text: string) => void;
  note?: string;
  scenario?: string;
  onReport?: () => void;
}) {
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [open, messages.length]);
  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <div className="space-y-3" data-testid="chat">
        <div ref={box} className="max-h-[46vh] min-h-24 overflow-y-auto space-y-2 py-1">
          {messages.map((m, i) =>
            m.from === "system" ? (
              <div key={m.id ?? i} className="text-center text-[14px] text-muted-foreground px-4">
                {plain(m.text)}
              </div>
            ) : (
              <div
                key={m.id ?? i}
                className={cn(
                  "flex flex-wrap items-end gap-x-1.5",
                  m.from === meId ? "justify-end" : "justify-start",
                )}
              >
                {m.from === meId && isRead(m.at) && (
                  <span
                    className="text-[12px] text-muted-foreground shrink-0 pb-0.5"
                    data-testid="read-mark"
                  >
                    已讀
                  </span>
                )}
                <div
                  className={cn(
                    "px-4 py-2.5 text-[16px] max-w-[78%] break-words",
                    m.from === meId
                      ? "bg-[#FEE64E] rounded-[20px] rounded-br-md"
                      : "bg-[#EFF5F1] rounded-[20px] rounded-bl-md",
                  )}
                >
                  {group && m.from !== meId && (
                    <div className="text-[13px] font-bold text-[#14704F]">{nameOf(m.from)}</div>
                  )}
                  {m.text}
                </div>
                {m.from !== meId && <div className="basis-full"><DangerHint text={m.text} scenario={scenario} onReport={onReport} /></div>}
              </div>
            ),
          )}
        </div>
        {note && <div className="text-[14px] text-muted-foreground text-center">{note}</div>}
        {presets.length > 0 && (
          <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-5 px-5">
            {presets.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onSend?.(t)}
                className="shrink-0 h-11 px-4 rounded-full border-2 border-[#094E3C] bg-card text-[15px] font-bold"
              >
                {t}
              </button>
            ))}
          </div>
        )}
        {onSend && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const t = text.trim().slice(0, 80);
              if (!t) return;
              onSend(t);
              setText("");
            }}
          >
            <input
              value={text}
              maxLength={80}
              onChange={(e) => setText(e.target.value)}
              placeholder="打少少字（唔使留電話）"
              aria-label="訊息"
              data-testid="interest-input"
              className="flex-1 min-w-0 h-12 px-4 rounded-full border border-border bg-background outline-none text-[16px]"
            />
            <button
              type="submit"
              disabled={!text.trim()}
              aria-label="傳送"
              className="w-12 h-12 rounded-full bg-[#094E3C] text-white grid place-items-center disabled:opacity-40 shrink-0"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>
        )}
      </div>
    </BottomSheet>
  );
}
