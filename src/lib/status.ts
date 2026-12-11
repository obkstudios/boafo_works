import type { BookingStatus, RequestStatus } from "./types";

type Tone = "teal" | "navy" | "amber" | "red" | "grey" | "green";

export const BOOKING_STATUS: Record<BookingStatus, { label: string; tone: Tone }> = {
  booked: { label: "Booked", tone: "navy" },
  en_route: { label: "On the way", tone: "teal" },
  inspecting: { label: "Inspecting", tone: "teal" },
  quote_submitted: { label: "Quote to review", tone: "amber" },
  quote_accepted: { label: "Quote accepted", tone: "teal" },
  quote_declined: { label: "Quote declined", tone: "red" },
  in_progress: { label: "Work in progress", tone: "teal" },
  completed: { label: "Completed – confirm", tone: "amber" },
  confirmed: { label: "Confirmed – awaiting payment", tone: "amber" },
  paid: { label: "Paid", tone: "green" },
  closed: { label: "Closed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "grey" },
};

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
  open: { label: "Choose a provider", tone: "amber" },
  matching: { label: "Waiting for provider", tone: "amber" },
  booked: { label: "Booked", tone: "navy" },
  expired: { label: "No provider found", tone: "red" },
  cancelled: { label: "Cancelled", tone: "grey" },
};

export const TONE_CLASSES: Record<Tone, string> = {
  teal: "bg-teal-50 text-teal-700 border-transparent",
  navy: "bg-navy-50 text-navy border-transparent",
  amber: "bg-amber-50 text-amber-700 border-transparent",
  red: "bg-danger-50 text-danger-700 border-transparent",
  grey: "bg-slate-100 text-slate-600 border-transparent",
  green: "bg-emerald-50 text-emerald-700 border-transparent",
};

/** The customer-facing timeline (spec §7) */
export const TIMELINE_STEPS: { key: string; label: string }[] = [
  { key: "requested", label: "Requested" },
  { key: "offer_sent", label: "Offer sent" },
  { key: "booked", label: "Booked" },
  { key: "en_route", label: "En route" },
  { key: "inspecting", label: "Inspecting" },
  { key: "quote_submitted", label: "Quote submitted" },
  { key: "quote_accepted", label: "Quote accepted" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "confirmed", label: "Confirmed" },
  { key: "paid", label: "Paid" },
  { key: "closed", label: "Closed" },
];

export const ACTIVE_BOOKING: BookingStatus[] = [
  "booked", "en_route", "inspecting", "quote_submitted", "quote_accepted", "quote_declined", "in_progress", "completed", "confirmed",
];
