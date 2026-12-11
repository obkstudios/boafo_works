import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import type { Notification } from "@/lib/types";
import { useAuth } from "./useAuth";

interface NotificationState {
  items: Notification[];
  unread: number;
  markAllRead: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  /** subscribe to new notifications of a given type (e.g. to play a sound) */
  onNew: (cb: (n: Notification) => void) => () => void;
}

const Ctx = createContext<NotificationState | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const uid = session?.user.id;
  const navigate = useNavigate();
  const [items, setItems] = useState<Notification[]>([]);
  const [listeners] = useState(() => new Set<(n: Notification) => void>());

  const load = useCallback(async () => {
    if (!uid) return;
    const { data } = await supabase.from("notifications").select("*").eq("user_id", uid)
      .order("created_at", { ascending: false }).limit(50);
    setItems((data ?? []) as Notification[]);
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    load();
    const ch = supabase
      .channel(`notifications-${uid}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, (payload) => {
        const n = payload.new as Notification;
        setItems((prev) => [n, ...prev].slice(0, 50));
        listeners.forEach((cb) => cb(n));
        toast(n.title, {
          description: n.body ?? undefined,
          action: n.link ? { label: "Open", onClick: () => navigate(n.link!) } : undefined,
        });
      })
      .subscribe();
    // reload when returning to the app (phones suspend websockets)
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { supabase.removeChannel(ch); document.removeEventListener("visibilitychange", onVis); };
  }, [uid, load, listeners, navigate]);

  const markAllRead = useCallback(async () => {
    if (!uid) return;
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase.from("notifications").update({ is_read: true }).eq("user_id", uid).eq("is_read", false);
  }, [uid]);

  const markRead = useCallback(async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await supabase.from("notifications").update({ is_read: true }).eq("id", id);
  }, []);

  const onNew = useCallback((cb: (n: Notification) => void) => {
    listeners.add(cb);
    return () => { listeners.delete(cb); };
  }, [listeners]);

  return (
    <Ctx.Provider value={{ items, unread: items.filter((n) => !n.is_read).length, markAllRead, markRead, onNew }}>
      {children}
    </Ctx.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
  return ctx;
}
