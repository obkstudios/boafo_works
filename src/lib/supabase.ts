import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  // eslint-disable-next-line no-console
  console.error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY – see README.");
}

export const supabase = createClient(url ?? "http://localhost", anonKey ?? "missing", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 5 } },
});

/** Calls a Postgres RPC and throws a readable Error on failure. */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(friendlyError(error.message));
  return data as T;
}

export function friendlyError(message: string): string {
  if (/Failed to fetch|NetworkError|network/i.test(message)) return "No connection. Check your data and try again.";
  if (/JWT|not authenticated/i.test(message)) return "Your session has expired. Please log in again.";
  if (/duplicate key.*phone/i.test(message)) return "This phone number is already registered.";
  if (/Database error saving new user/i.test(message)) return "We could not create your account. Check your phone number and try again.";
  if (/permission denied|row-level security/i.test(message)) return "You are not allowed to do that.";
  return message;
}
