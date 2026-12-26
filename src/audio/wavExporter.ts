export type WavBitDepth = 16 | 24

const HEADER = 44

/**
 * Stereo little-endian PCM WAV.
 *
 * TPDF dither (two uniform random values, two steps wide in total) is added
 * before rounding. It turns rounding error, which would follow the music and
 * distort quiet passages and fade-outs, into a constant and far quieter hiss.
 */
export function encodeWav(
  left: Float32Array, right: Float32Array, sampleRate: number, bitDepth: WavBitDepth, random: () => number = Math.random,
): ArrayBuffer {
  const frameSize = (2 * bitDepth) / 8
  const dataSize = left.length * frameSize
  const out = new ArrayBuffer(HEADER + dataSize)
  const view = new DataView(out)
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, HEADER - 8 + dataSize, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * frameSize, true)
  view.setUint16(32, frameSize, true)
  view.setUint16(34, bitDepth, true)
  text(36, 'data')
  view.setUint32(40, dataSize, true)

  const bytes = new Uint8Array(out)
  const max = 2 ** (bitDepth - 1) - 1
  let at = HEADER
  const write = (sample: number) => {
    const dithered = Math.round(sample * max + random() - random())
    const v = Math.max(-max - 1, Math.min(max, dithered))
    bytes[at++] = v & 255
    bytes[at++] = (v >> 8) & 255
    if (bitDepth === 24) bytes[at++] = (v >> 16) & 255
  }
  for (let i = 0; i < left.length; i++) {
    write(left[i])
    write(right[i])
  }
  return out
}
