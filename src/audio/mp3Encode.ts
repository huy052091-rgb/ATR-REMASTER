import { Mp3Encoder } from '@breezystack/lamejs'

const KBPS = 320
const FRAME = 1152
const FRAMES_PER_CALL = 64

/** Stereo 320 kbps MP3. The 16-bit input that LAME takes gets TPDF dither. */
export function encodeMp3(
  left: Float32Array, right: Float32Array, sampleRate: number, random: () => number = Math.random,
): Uint8Array<ArrayBuffer>[] {
  const encoder = new Mp3Encoder(2, sampleRate, KBPS)
  const toInt16 = (source: Float32Array, from: number, to: number) => {
    const out = new Int16Array(to - from)
    for (let i = from; i < to; i++) {
      out[i - from] = Math.max(-32768, Math.min(32767, Math.round(source[i] * 32767 + random() - random())))
    }
    return out
  }
  const parts: Uint8Array<ArrayBuffer>[] = []
  const step = FRAME * FRAMES_PER_CALL
  for (let from = 0; from < left.length; from += step) {
    const to = Math.min(left.length, from + step)
    parts.push(new Uint8Array(encoder.encodeBuffer(toInt16(left, from, to), toInt16(right, from, to))))
  }
  parts.push(new Uint8Array(encoder.flush()))
  return parts
}
