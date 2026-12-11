import { useEffect, useRef, useState } from "react";

/**
 * Seconds left until `expiresAt`, corrected for the difference between the phone clock and the server clock.
 * `serverNow` is the server time returned with the data.
 */
export function useCountdown(expiresAt: string | null | undefined, serverNow?: string | null, onZero?: () => void): number {
  const offset = useRef(0);
  const fired = useRef(false);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (serverNow) offset.current = new Date(serverNow).getTime() - Date.now();
  }, [serverNow]);

  useEffect(() => {
    fired.current = false;
    if (!expiresAt) { setLeft(0); return; }
    const end = new Date(expiresAt).getTime();
    const tick = () => {
      const s = Math.max(0, Math.round((end - (Date.now() + offset.current)) / 1000));
      setLeft(s);
      if (s === 0 && !fired.current) { fired.current = true; onZero?.(); }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt]);

  return left;
}

export function mmss(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
