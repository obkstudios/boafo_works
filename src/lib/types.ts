export type Role = "customer" | "provider" | "admin";
export type AccountStatus = "active" | "suspended" | "deactivated";
export type VerificationStatus = "not_submitted" | "pending" | "approved" | "rejected";
export type TrustBadge = "none" | "standard" | "certified";
export type RequestStatus = "open" | "matching" | "booked" | "expired" | "cancelled";
export type BookingStatus =
  | "booked" | "en_route" | "inspecting" | "quote_submitted" | "quote_accepted" | "quote_declined"
  | "in_progress" | "completed" | "confirmed" | "paid" | "closed" | "cancelled";

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  phone: string;
  account_status: AccountStatus;
  status_reason: string | null;
  created_at: string;
}

export interface CustomerProfile {
  user_id: string;
  home_address: string | null;
  community: string | null;
  latitude: number | null;
  longitude: number | null;
  rating_avg: number | null;
  rating_count: number;
}

export interface ProviderProfile {
  user_id: string;
  business_name: string | null;
  bio: string | null;
  years_experience: number | null;
  base_address: string | null;
  community: string | null;
  latitude: number | null;
  longitude: number | null;
  service_radius_km: number;
  verification_status: VerificationStatus;
  trust_badge: TrustBadge;
  is_online: boolean;
  rating_avg: number | null;
  rating_count: number;
  completed_jobs: number;
  strike_count: number;
  commission_owed: number;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string;
  callout_fee: number;
  estimate_min: number;
  estimate_max: number;
  requires_certificate: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface ProviderPublic {
  id: string;
  full_name: string;
  business_name: string | null;
  trust_badge: TrustBadge;
  rating_avg: number | null;
  rating_count: number;
  completed_jobs: number;
  years_experience: number | null;
  community: string | null;
}

export interface Quote {
  id: string;
  booking_id: string;
  version: number;
  findings: string;
  labour_cost: number;
  materials_cost: number;
  callout_fee: number;
  total: number;
  status: "submitted" | "accepted" | "declined" | "superseded";
  submitted_at: string;
}

export interface Payment {
  id: string;
  booking_id: string;
  payment_type: "callout_fee" | "final_payment";
  amount: number;
  method: "cash";
  commission: number;
  recorded_at: string;
}

export interface Booking {
  id: string;
  request_id: string;
  customer_id: string;
  provider_id: string;
  callout_fee: number;
  status: BookingStatus;
  cancelled_by: "customer" | "provider" | null;
  cancel_reason: string | null;
  callout_due: boolean;
  completed_at: string | null;
  confirmed_at: string | null;
  created_at: string;
}

export interface BookingDetail {
  booking: Booking;
  request: {
    id: string; description: string; steps_already_tried: string | null; area: string | null; preferred_time: string;
    created_at: string; estimate_min: number; estimate_max: number;
    address: string | null; latitude: number | null; longitude: number | null;
  };
  category: { id: string; name: string; icon: string };
  photos: string[];
  first_offer_at: string | null;
  history: { status: BookingStatus; changed_at: string }[];
  quotes: Quote[];
  payments: Payment[];
  provider: ProviderPublic | null;
  customer: { id: string; full_name: string; rating_avg: number | null; rating_count: number };
  my_review: { rating: number; comment: string | null } | null;
  is_favourite: boolean;
  reports: { id: string; description: string; status: string; created_at: string; resolution_note: string | null }[];
  server_now: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
}
