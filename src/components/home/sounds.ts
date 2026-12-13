"use client";

/**
 * Small reward sounds, synthesised with the Web Audio API (no audio files).
 * The audio context is created on the first check-off, which is a tap, so
 * browsers that need a user gesture before playing sound allow it.
 */

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!context) {
    const Ctor = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    // Mix with music instead of pausing it, and stay quiet with the iPhone's silent switch (Safari 17+).
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "ambient";
    context = new Ctor();
  }
  if (context.state === "suspended") void context.resume();
  return context;
}

/** One note with a fast attack and an exponential fade, like a struck bell. */
function note(ac: AudioContext, frequency: number, start: number, length: number, volume: number, type: OscillatorType = "sine") {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ac.destination);
  osc.start(start);
  osc.stop(start + length + 0.05);
}

/** Two rising notes for a check-off ("pling"). */
export function playCheck() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  note(ac, 783.99, t, 0.22, 0.13); // G5
  note(ac, 1567.98, t, 0.12, 0.025); // its octave, for a little shine
  note(ac, 1046.5, t + 0.075, 0.45, 0.14); // C6
  note(ac, 2093, t + 0.075, 0.2, 0.03); // its octave
}

/** Rising arpeggio for "all of my tasks are done". */
export function playAllDone() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notes.forEach((f, i) => note(ac, f, t + i * 0.11, i === notes.length - 1 ? 1.1 : 0.35, 0.13, "triangle"));
  note(ac, 1318.5, t + 0.33, 1.1, 0.05); // E6 on top of the last note
  note(ac, 1567.98, t + 0.44, 0.9, 0.035); // G6 sparkle
}
