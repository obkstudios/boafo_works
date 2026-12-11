import type { ReactNode } from "react";
import { NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import {
  Home, ClipboardList, MessageCircle, User, Briefcase, Wallet, LayoutDashboard, ShieldCheck, Tags, CalendarCheck,
  Users, Flag, LogOut, AlertTriangle, type LucideIcon,
} from "lucide-react";
import { useAuth, homeFor } from "@/hooks/useAuth";
import { NotificationsProvider } from "@/hooks/useNotifications";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FullPageSpinner } from "./common";
import { NotificationBell } from "./NotificationBell";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2 text-[19px] font-semibold tracking-[-0.03em]", light ? "text-white" : "text-ink")}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <rect width="32" height="32" rx="9" fill={light ? "#fff" : "#1F3A5F"} />
        <path d="M10.5 8h6.2a4.4 4.4 0 0 1 2.5 8 4.8 4.8 0 0 1-2.2 8.9h-6.5z" fill="none" stroke={light ? "#1F3A5F" : "#fff"} strokeWidth="2.4" strokeLinejoin="round" />
        <circle cx="23.5" cy="9" r="2.6" fill="#2A6F6F" />
      </svg>
      Boafo
    </span>
  );
}

/** Route guard: only the given role may pass. */
export function RequireRole({ role }: { role: Role }) {
  const { session, profile, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!profile) return <FullPageSpinner />;
  if (profile.role !== role) return <Navigate to={homeFor(profile.role)} replace />;
  return (
    <NotificationsProvider>
      <Outlet />
    </NotificationsProvider>
  );
}

export function SuspendedBanner() {
  const { profile } = useAuth();
  if (profile?.account_status !== "suspended") return null;
  return (
    <div className="mx-4 mt-3 flex items-start gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700 ring-1 ring-inset ring-amber-100 lg:mx-10 lg:mt-6" role="alert">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <p>
        <strong>Your account is suspended.</strong>{" "}
        {profile.role === "provider" ? "You cannot go online or receive offers." : "You cannot create new requests."}
        {profile.status_reason && <> Reason: {profile.status_reason}</>}
      </p>
    </div>
  );
}

interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean }

const CUSTOMER_NAV: NavItem[] = [
  { to: "/app", label: "Home", icon: Home, end: true },
  { to: "/app/requests", label: "Requests", icon: ClipboardList },
  { to: "/app/messages", label: "Messages", icon: MessageCircle },
  { to: "/app/profile", label: "Profile", icon: User },
];
const PROVIDER_NAV: NavItem[] = [
  { to: "/pro", label: "Jobs", icon: Briefcase, end: true },
  { to: "/pro/earnings", label: "Earnings", icon: Wallet },
  { to: "/pro/messages", label: "Messages", icon: MessageCircle },
  { to: "/pro/profile", label: "Profile", icon: User },
];

/**
 * Customer / provider shell.
 * Phones: navy header + bottom tab bar.
 * Laptops (lg and up): light sidebar on the left, wide content area, no tab bar.
 */
export function MobileShell({ kind, children }: { kind: "customer" | "provider"; children?: ReactNode }) {
  const nav = kind === "customer" ? CUSTOMER_NAV : PROVIDER_NAV;
  const { profile, signOut } = useAuth();
  return (
    <div className="min-h-screen bg-canvas lg:flex">
      <SideNav nav={nav} subtitle={kind === "provider" ? "Service provider" : "Customer"} name={profile?.full_name ?? ""} onSignOut={signOut} />

      <div className="flex-1 lg:ml-64">
        {/* Phone header */}
        <header className="sticky top-0 z-30 bg-navy lg:hidden">
          <div className="kente" aria-hidden />
          <div className="flex h-14 items-center justify-between px-4">
            <Logo light />
            <NotificationBell />
          </div>
        </header>
        {/* Laptop top bar */}
        <div className="sticky top-0 z-20 hidden h-16 items-center justify-between border-b border-line bg-canvas/85 px-10 backdrop-blur lg:flex">
          <p className="text-sm text-muted-foreground">
            {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Accra" })}
          </p>
          <NotificationBell dark={false} />
        </div>
        <SuspendedBanner />
        <main className="pb-safe mx-auto max-w-lg px-4 pt-5 lg:max-w-6xl lg:px-10 lg:pb-14 lg:pt-8">{children ?? <Outlet />}</main>
      </div>

      {/* Phone tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Main">
        <ul className="mx-auto grid max-w-lg grid-cols-4">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink to={to} end={end}
                className={({ isActive }) => cn("relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  isActive ? "text-teal" : "text-slate-500 hover:text-navy")}>
                {({ isActive }) => (<>
                  {isActive && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-teal" aria-hidden />}
                  <Icon className="h-[22px] w-[22px]" strokeWidth={isActive ? 2.2 : 1.8} aria-hidden />{label}
                </>)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function SideNav({ nav, subtitle, name, onSignOut, label = "Main" }: { nav: NavItem[]; subtitle: string; name: string; onSignOut: () => void; label?: string }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-white lg:flex">
      <div className="kente" aria-hidden />
      <div className="flex h-16 items-center px-6"><Logo /></div>
      <nav aria-label={label} className="flex flex-1 flex-col gap-0.5 px-3 pt-2">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => cn("flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
              isActive ? "bg-navy-50 text-ink" : "text-slate-600 hover:bg-canvas hover:text-ink")}>
            {({ isActive }) => (<><Icon className={cn("h-[18px] w-[18px]", isActive ? "text-teal" : "text-slate-400")} aria-hidden />{label}</>)}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-line p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-navy-50 text-[13px] font-semibold text-navy">
            {name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("")}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{name}</p>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
          <button onClick={onSignOut} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-canvas hover:text-ink" aria-label="Log out">
            <LogOut className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </aside>
  );
}

const ADMIN_NAV: NavItem[] = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/verifications", label: "Verification queue", icon: ShieldCheck },
  { to: "/admin/categories", label: "Categories & pricing", icon: Tags },
  { to: "/admin/bookings", label: "Bookings", icon: CalendarCheck },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/reports", label: "Problem reports", icon: Flag },
];

export function AdminLayout() {
  const { profile, signOut } = useAuth();
  return (
    <div className="min-h-screen bg-canvas lg:flex">
      <SideNav nav={ADMIN_NAV} subtitle="Administrator" name={profile?.full_name ?? ""} onSignOut={signOut} label="Admin" />
      {/* Admin on a phone: navy header with scrollable section tabs */}
      <header className="sticky top-0 z-30 bg-navy lg:hidden">
        <div className="kente" aria-hidden />
        <div className="flex h-14 items-center justify-between px-4"><Logo light /><NotificationBell /></div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-3 pb-2">
          {ADMIN_NAV.map(({ to, label, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => cn("flex min-h-[36px] shrink-0 items-center rounded-full px-3 text-[13px] font-medium",
                isActive ? "bg-white text-ink" : "text-navy-100 hover:bg-white/10")}>{label}</NavLink>
          ))}
        </nav>
      </header>
      <div className="flex-1 lg:ml-64">
        <div className="sticky top-0 z-20 hidden h-16 items-center justify-between border-b border-line bg-canvas/85 px-10 backdrop-blur lg:flex">
          <p className="text-sm text-muted-foreground">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Accra" })}</p>
          <NotificationBell dark={false} />
        </div>
        <main className="mx-auto max-w-6xl p-4 lg:px-10 lg:py-8"><Outlet /></main>
      </div>
    </div>
  );
}
