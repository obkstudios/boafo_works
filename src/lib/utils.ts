import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** GH₵120 or GH₵120.50 */
export function cedi(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  const hasPesewas = Math.round(v * 100) % 100 !== 0;
  return "GH₵" + v.toLocaleString("en-GB", { minimumFractionDigits: hasPesewas ? 2 : 0, maximumFractionDigits: 2 });
}

/** GH₵150–600: one currency sign, stays on one line */
export function cediRange(min: number | string, max: number | string): string {
  return `${cedi(min)}\u2060–\u2060${Number(max).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
}

const TZ = "Africa/Accra";
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
}
export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return formatDate(iso);
}

export function initials(name: string | null | undefined): string {
  return (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

/** Ghana phone: 0XXXXXXXXX or +233XXXXXXXXX → +233XXXXXXXXX, else null */
export function normalizeGhanaPhone(input: string): string | null {
  const d = input.replace(/[\s\-()]/g, "");
  if (/^0\d{9}$/.test(d)) return "+233" + d.slice(1);
  if (/^\+233\d{9}$/.test(d)) return d;
  if (/^233\d{9}$/.test(d)) return "+" + d;
  return null;
}
export function displayPhone(e164: string): string {
  const local = "0" + e164.replace(/^\+233/, "");
  return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

export const GHANA_CARD_RE = /^GHA-\d{9}-\d$/;
export const PHONE_HINT = "Use a Ghana number like 024 123 4567";
