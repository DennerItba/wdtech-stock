let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    audioCtx = new AudioContextClass();
  }
  return audioCtx;
}

// Libera o áudio no Safari (iOS) durante o toque do usuário
export function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  } catch {}
}

export function playBeep(type: "success" | "error" = "success") {
  try {
    const ctx = getAudioContext();
    if (ctx.state === "suspended") ctx.resume();

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    if (type === "success") {
      // Bip agudo clássico de coletor e leitor de PDV
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(1800, ctx.currentTime);
      gainNode.gain.setValueAtTime(0.15, ctx.currentTime);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.12);
    } else {
      // Bip grave duplo para produto não localizado
      oscillator.type = "sawtooth";
      oscillator.frequency.setValueAtTime(300, ctx.currentTime);
      gainNode.gain.setValueAtTime(0.12, ctx.currentTime);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.25);
    }
  } catch {
    // Ignora se o navegador restringir áudio
  }
}
