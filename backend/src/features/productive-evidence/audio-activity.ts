/** Acoustic activity from decoded mono PCM, not a judgment of fluency or pronunciation. */
export function audioActivity(pcm: Float32Array, sampleRate: number) {
  if (!Number.isInteger(sampleRate) || sampleRate <= 0)
    throw Error("Invalid sample rate");
  const frame = Math.max(1, Math.round(sampleRate * 0.02));
  let active = 0;
  for (let i = 0; i < pcm.length; i += frame) {
    const end = Math.min(pcm.length, i + frame);
    let energy = 0;
    for (let j = i; j < end; j++) {
      if (!Number.isFinite(pcm[j])) throw Error("Invalid PCM");
      energy += pcm[j] ** 2;
    }
    if (Math.sqrt(energy / (end - i)) >= 0.01) active += end - i;
  }
  return {
    durationSeconds: pcm.length / sampleRate,
    activeSeconds: active / sampleRate,
  };
}
