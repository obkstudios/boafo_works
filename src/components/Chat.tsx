import { useEffect, useRef, useState, type FormEvent } from "react";
import { Send, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase, friendlyError } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatDateTime } from "@/lib/utils";
import { EmptyState, Spinner } from "./common";

interface Message { id: string; booking_id: string; sender_id: string; content: string; created_at: string }

export function Chat({ bookingId, otherName }: { bookingId: string; otherName: string }) {
  const { session } = useAuth();
  const me = session?.user.id;
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data } = await supabase.from("messages").select("*").eq("booking_id", bookingId).order("created_at").limit(300);
      if (alive) setMessages((data ?? []) as Message[]);
    };
    load();
    const ch = supabase
      .channel(`chat-${bookingId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `booking_id=eq.${bookingId}` }, (p) => {
        const m = p.new as Message;
        setMessages((prev) => (prev && !prev.some((x) => x.id === m.id) ? [...prev, m] : prev));
      })
      .subscribe();
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; supabase.removeChannel(ch); document.removeEventListener("visibilitychange", onVis); };
  }, [bookingId]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages?.length]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content || !me) return;
    setSending(true);
    const { data, error } = await supabase.from("messages").insert({ booking_id: bookingId, sender_id: me, content }).select().single();
    setSending(false);
    if (error) { toast.error(friendlyError(error.message)); return; }
    setText("");
    setMessages((prev) => (prev && !prev.some((x) => x.id === data.id) ? [...prev, data as Message] : prev));
  }

  if (!messages) return <Spinner />;
  return (
    <div className="flex flex-col gap-3">
      <div className="max-h-[55vh] min-h-[200px] lg:max-h-[65vh] lg:min-h-[420px] space-y-2 overflow-y-auto rounded-3xl bg-white p-4 shadow-soft" aria-live="polite">
        {messages.length === 0 ? (
          <EmptyState icon={MessageCircle} title="No messages yet" text={`Say hello to ${otherName}. Your phone number stays private.`} />
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cn("flex", m.sender_id === me ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] rounded-2xl px-3 py-2 text-[15px]", m.sender_id === me ? "rounded-br-md bg-teal text-white" : "rounded-bl-md bg-surface text-navy")}>
                <p className="whitespace-pre-wrap break-words">{m.content}</p>
                <p className={cn("mt-0.5 text-[11px]", m.sender_id === me ? "text-teal-50" : "text-muted-foreground")}>{formatDateTime(m.created_at)}</p>
              </div>
            </div>
          ))
        )}
        <div ref={bottom} />
      </div>
      <form onSubmit={send} className="flex gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${otherName}`} maxLength={2000} aria-label="Message" />
        <Button type="submit" size="icon" loading={sending} aria-label="Send" disabled={!text.trim()}>
          {!sending && <Send className="h-5 w-5" />}
        </Button>
      </form>
    </div>
  );
}
