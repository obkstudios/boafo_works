import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";

export interface RealtimeSpec { table: string; filter?: string; event?: "INSERT" | "UPDATE" | "DELETE" | "*" }

/** Calls `onChange` whenever any of the given tables change (RLS applies). Also refreshes when the app regains focus. */
export function useRealtime(key: string | null, specs: RealtimeSpec[], onChange: () => void) {
  const cb = useRef(onChange);
  cb.current = onChange;
  const specKey = JSON.stringify(specs);

  useEffect(() => {
    if (!key) return;
    let ch = supabase.channel(`rt-${key}-${Math.random().toString(36).slice(2, 7)}`);
    for (const s of JSON.parse(specKey) as RealtimeSpec[]) {
      ch = ch.on(
        "postgres_changes" as never,
        { event: s.event ?? "*", schema: "public", table: s.table, ...(s.filter ? { filter: s.filter } : {}) } as never,
        () => cb.current(),
      );
    }
    ch.subscribe();
    const onVis = () => { if (document.visibilityState === "visible") cb.current(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { supabase.removeChannel(ch); document.removeEventListener("visibilitychange", onVis); };
  }, [key, specKey]);
}
