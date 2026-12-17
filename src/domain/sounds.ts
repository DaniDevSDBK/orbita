export type SoundCue = 'ok' | 'mal' | 'fin' | 'meta' | 'toque';

// [frecuencia en Hz, retardo en s]
type Voice = { notes: [number, number][]; volume: number; attack: number; release: number; cutoff: number };

const voices: Record<SoundCue, Voice> = {
  toque: { notes: [[659.25, 0]], volume: .014, attack: .006, release: .09, cutoff: 3000 },
  ok: { notes: [[659.25, 0], [987.77, .075]], volume: .032, attack: .01, release: .26, cutoff: 4000 },
  mal: { notes: [[349.23, 0]], volume: .028, attack: .012, release: .24, cutoff: 2000 },
  fin: { notes: [[523.25, 0], [783.99, .09], [1046.5, .18]], volume: .028, attack: .012, release: .38, cutoff: 4500 },
  meta: { notes: [[523.25, 0], [659.25, .085], [783.99, .17], [1046.5, .255]], volume: .026, attack: .012, release: .45, cutoff: 4500 },
};

let audio: AudioContext | null = null;

function schedule(ctx: BaseAudioContext, cue: SoundCue): void {
  const { notes, volume, attack, release, cutoff } = voices[cue];
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  filter.Q.value = .4;
  filter.connect(ctx.destination);
  for (const [frequency, delay] of notes) {
    const start = ctx.currentTime + .01 + delay;
    // Un solo seno por nota, sin armónicos: suena limpio.
    for (const [ratio, level, length] of [[1, 1, 1]]) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const end = start + attack + release * length;
      oscillator.frequency.value = frequency * ratio;
      gain.gain.value = 0;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume * level, start + attack);
      gain.gain.setTargetAtTime(0, start + attack, release * length / 5);
      oscillator.connect(gain).connect(filter);
      oscillator.start(start);
      oscillator.stop(end);
    }
  }
}

/** Short, soft Web Audio cues, kept local and optional. */
export function playSound(cue: SoundCue, enabled = true): void {
  if (!enabled) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume().catch(() => undefined);
    schedule(audio, cue);
  } catch {
    // Audio is optional; the study flow must work when the WebView blocks it.
  }
}
