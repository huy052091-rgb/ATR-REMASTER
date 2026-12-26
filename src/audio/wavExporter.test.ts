import { describe, expect, it } from 'vitest'
import { encodeWav } from './wavExporter'

const noDither = () => 0.5
const read = (wav: ArrayBuffer, bits: 16 | 24) => {
  const view = new DataView(wav)
  const size = bits / 8
  return Array.from({ length: (wav.byteLength - 44) / size }, (_, i) =>
    bits === 16 ? view.getInt16(44 + i * 2, true) : view.getInt32(43 + i * 3, true) >> 8)
}
/** Repeatable uniform random numbers. */
const generator = (seed = 1) => () => (seed = (seed * 48271) % 2147483647) / 2147483647

describe('encodeWav', () => {
  it.each([16, 24] as const)('writes a correct %i-bit stereo header', (bits) => {
    const wav = encodeWav(new Float32Array(10), new Float32Array(10), 44100, bits, noDither)
    const view = new DataView(wav)
    const frame = bits / 4
    expect(String.fromCharCode(...new Uint8Array(wav, 0, 4))).toBe('RIFF')
    expect(view.getUint32(4, true)).toBe(wav.byteLength - 8)
    expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true)]).toEqual([1, 2, 44100])
    expect([view.getUint32(28, true), view.getUint16(32, true), view.getUint16(34, true)]).toEqual([44100 * frame, frame, bits])
    expect(view.getUint32(40, true)).toBe(10 * frame)
  })

  it('writes interleaved little-endian samples and clamps overs', () => {
    const l = Float32Array.of(0.5, 2)
    const r = Float32Array.of(-1, -2)
    expect(read(encodeWav(l, r, 48000, 24, noDither), 24)).toEqual([4194304, -8388607, 8388607, -8388608])
    expect(read(encodeWav(l, r, 48000, 16, noDither), 16)).toEqual([16384, -32767, 32767, -32768])
  })

  it.each([16, 24] as const)('keeps a signal below one %i-bit step alive through TPDF dither', (bits) => {
    const step = 1 / (2 ** (bits - 1) - 1)
    const quiet = new Float32Array(200000).fill(0.3 * step)
    const plain = read(encodeWav(quiet, quiet, 48000, bits, noDither), bits)
    expect(plain.every((v) => v === 0)).toBe(true)

    const dithered = read(encodeWav(quiet, quiet, 48000, bits, generator()), bits)
    const mean = dithered.reduce((sum, v) => sum + v, 0) / dithered.length
    const variance = dithered.reduce((sum, v) => sum + (v - mean) ** 2, 0) / dithered.length
    expect(mean).toBeCloseTo(0.3, 1)
    expect(variance).toBeCloseTo(0.25, 1) // TPDF: constant noise power whatever the signal
    expect(dithered.every((v) => Math.abs(v) <= 2)).toBe(true)
  })
})
