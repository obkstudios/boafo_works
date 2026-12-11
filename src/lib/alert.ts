/** Short two-tone alert + vibration for incoming offers (no audio file to download). */
let ctx: AudioContext | null = null;

export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
  } catch { /* audio not available */ }
}

export function playOfferAlert() {
  try {
    unlockAudio();
    if (ctx) {
      const now = ctx.currentTime;
      [880, 1320, 880, 1320].forEach((f, i) => {
        const o = ctx!.createOscillator();
        const g = ctx!.createGain();
        o.frequency.value = f;
        o.type = "sine";
        g.gain.setValueAtTime(0.0001, now + i * 0.18);
        g.gain.exponentialRampToValueAtTime(0.4, now + i * 0.18 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.16);
        o.connect(g).connect(ctx!.destination);
        o.start(now + i * 0.18);
        o.stop(now + i * 0.18 + 0.17);
      });
    }
  } catch { /* ignore */ }
  if ("vibrate" in navigator) navigator.vibrate([250, 120, 250, 120, 400]);
}
