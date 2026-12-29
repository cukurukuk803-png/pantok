let context: AudioContext | null = null;
let unlocked = false;

export function audioUnlocked(): boolean {
  return unlocked;
}

export function unlockAudio(): void {
  unlocked = true;
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) {
      context = context || new Ctor();
      void context.resume();
      const osc = context.createOscillator();
      const gain = context.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 0.03);
    }
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new Event('pantok:unlock'));
  } catch {
    /* ignore */
  }
}
