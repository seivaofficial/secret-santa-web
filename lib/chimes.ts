// A short celesta-like chord. Create audio only after a deliberate gesture.
let ctx: AudioContext | undefined;
let active: GainNode | undefined;
export function quiet() {
  try { if (active) active.gain.setTargetAtTime(0, active.context.currentTime, 0.02); } catch {}
}
export function bell(kind: "on" | "letter" | "draw" | "magic") {
  try {
    quiet();
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const master = ctx.createGain();
    active = master;
    master.connect(ctx.destination);
    const tune = {on:[784,988,1175],letter:[659,988],draw:[587,784,988,1175],magic:[523,659,784,988,1047,1319,1568]}[kind];
    for (const [i, pitch] of tune.entries()) {
      const start = ctx.currentTime + i * (kind === "magic" ? 0.088 : 0.125);
      for (const harmonic of [1, 2.01, 3.96]) {
        const gain = ctx.createGain(), source = ctx.createOscillator();
        source.frequency.value = pitch * harmonic;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.074 / harmonic ** 2, start + 0.009);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.55 / Math.sqrt(harmonic));
        source.connect(gain).connect(master);
        source.start(start);
        source.stop(start + 1.7);
      }
    }
  } catch { /* Audio is optional in older mobile browsers. */ }
}
