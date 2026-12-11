import { Bell, BellOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useNotifications } from "@/hooks/useNotifications";
import { cn, timeAgo } from "@/lib/utils";
import { EmptyState } from "./common";

export function NotificationBell({ dark = true }: { dark?: boolean }) {
  const { items, unread, markAllRead, markRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className={cn("relative flex h-11 w-11 items-center justify-center rounded-full", dark ? "text-white hover:bg-white/10" : "text-navy hover:bg-navy-50")}
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell className="h-6 w-6" aria-hidden />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1 text-[11px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader className="flex flex-row items-center justify-between">
          <DialogTitle>Notifications</DialogTitle>
        </DialogHeader>
        {unread > 0 && <Button variant="ghost" size="sm" className="mb-2 -mt-2" onClick={markAllRead}>Mark all as read</Button>}
        {items.length === 0 ? (
          <EmptyState icon={BellOff} title="No notifications yet" text="Updates about your jobs will appear here." />
        ) : (
          <ul className="divide-y divide-border">
            {items.map((n) => (
              <li key={n.id}>
                <button className={cn("flex w-full gap-3 py-3 text-left", !n.is_read && "font-medium")}
                  onClick={() => { markRead(n.id); setOpen(false); if (n.link) navigate(n.link); }}>
                  <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", n.is_read ? "bg-transparent" : "bg-amber")} aria-hidden />
                  <span className="flex-1">
                    <span className="block text-sm">{n.title}</span>
                    {n.body && <span className="block text-sm font-normal text-muted-foreground">{n.body}</span>}
                    <span className="block text-xs font-normal text-muted-foreground">{timeAgo(n.created_at)}{!n.is_read && " · unread"}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
