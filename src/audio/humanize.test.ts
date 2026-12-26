import { describe, expect, it } from 'vitest'
import { humanizeAmounts, tubeShape } from './humanize'

/** Level of one harmonic of a shaped sine, in dB below the fundamental. */
function harmonicDb(order: number): number {
  const n = 4096
  const level = (k: number) => {
    let re = 0
    let im = 0
    for (let i = 0; i < n; i++) {
      const phase = (2 * Math.PI * i) / n
      const y = tubeShape(0.35 * Math.sin(phase))
      re += y * Math.cos(k * phase)
      im += y * Math.sin(k * phase)
    }
    return Math.hypot(re, im)
  }
  return 20 * Math.log10(level(order) / level(1))
}

describe('humanize vocal', () => {
  it('does nothing at 0', () => {
    for (const value of Object.values(humanizeAmounts(0))) expect(value).toBeCloseTo(0, 12)
  })
  it('reaches the stated limits at 100 and scales in between', () => {
    expect(humanizeAmounts(100)).toMatchObject({ throatDb: 1.2, deglazeDb: -3.5, focus: 1 })
    expect(humanizeAmounts(50).deglazeDb).toBeCloseTo(-1.75)
  })
  it('keeps silence silent and quiet signals at their level', () => {
    expect(tubeShape(0)).toBe(0)
    expect(tubeShape(1e-4) / 1e-4).toBeCloseTo(1, 3)
  })
  it('adds gentle even and odd harmonics', () => {
    for (const order of [2, 3]) {
      expect(harmonicDb(order)).toBeLessThan(-20)
      expect(harmonicDb(order)).toBeGreaterThan(-60)
    }
  })
})
