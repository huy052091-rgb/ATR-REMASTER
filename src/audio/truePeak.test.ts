import { expect, it } from 'vitest'
import { gainToDb } from './kernels'
import { interpolationFilter, zeroStuff } from './truePeak'

/** What the ConvolverNode does, for a stretch well inside the signal. */
function interpolatedPeakDb(x: Float32Array): number {
  const taps = interpolationFilter()
  const stuffed = new Float32Array(x.length * 4)
  zeroStuff(x, 0, x.length, stuffed)
  let peak = 0
  for (let i = 1000; i < stuffed.length - 1000; i++) {
    let sum = 0
    for (let k = 0; k < taps.length; k++) sum += taps[k] * stuffed[i - k]
    peak = Math.max(peak, Math.abs(sum))
  }
  return gainToDb(peak)
}

it('finds the 3 dB peak hidden between the samples of a quarter-rate sine', () => {
  const x = Float32Array.from({ length: 1000 }, (_, i) => Math.sin((Math.PI / 2) * i + Math.PI / 4))
  expect(gainToDb(Math.max(...x))).toBeCloseTo(-3, 1)
  expect(interpolatedPeakDb(x)).toBeCloseTo(0, 1)
})

it.each([100, 1000, 10000, 18000])('is flat at %i Hz', (hz) => {
  const x = Float32Array.from({ length: 2000 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / 48000))
  expect(Math.abs(interpolatedPeakDb(x))).toBeLessThan(0.15)
})

it('treats frames outside the song as silence', () => {
  const target = new Float32Array(16)
  zeroStuff(Float32Array.of(1, 2), -1, 3, target)
  expect([...target].filter((v, i) => i % 4 === 0 || v)).toEqual([0, 1, 2, 0])
})
