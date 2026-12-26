const DEFAULT_RATE = 48000
const MP3_RATES: Record<number, readonly number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
}

/**
 * Reads the sample rate from a WAV or MP3 header. decodeAudioData resamples to
 * the context rate, so the context has to be created at the song's own rate.
 */
export function sniffSampleRate(data: ArrayBuffer): number {
  const view = new DataView(data)
  const bytes = new Uint8Array(data)
  const tag = (at: number, length = 4) => String.fromCharCode(...bytes.subarray(at, at + length))
  const usable = (rate: number) => (rate >= 32000 && rate <= 96000 ? rate : DEFAULT_RATE)

  if (tag(0) === 'RIFF' && tag(8) === 'WAVE') {
    for (let at = 12; at + 16 <= bytes.length; ) {
      if (tag(at) === 'fmt ') return usable(view.getUint32(at + 12, true))
      const size = view.getUint32(at + 4, true)
      at += 8 + size + (size % 2)
    }
    return DEFAULT_RATE
  }

  let start = 0
  if (tag(0, 3) === 'ID3' && bytes.length > 10) {
    start = 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9])
  }
  for (let i = start; i + 2 < Math.min(bytes.length, start + 8192); i++) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue
    const layer = (bytes[i + 1] >> 1) & 3
    const rate = MP3_RATES[(bytes[i + 1] >> 3) & 3]?.[(bytes[i + 2] >> 2) & 3]
    if (layer === 1 && rate) return usable(rate)
  }
  return DEFAULT_RATE
}
