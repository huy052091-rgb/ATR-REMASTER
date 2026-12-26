import { describe, expect, it } from 'vitest'
import { diagnose, measureTone, type ToneMeasurement } from './audioAnalyzer'
import { Biquad } from './kernels'
import { LIMITS, NEUTRAL_SETTINGS, type MasterSettings } from './presets'

const RATE = 48000

/** Pink-like noise: the same power in every octave, falling a little towards the top as music does. */
function song(seconds: number, { side = 0.4, boostHz = 0, boost = 0, gain = 0.1, rate = RATE } = {}) {
  let seed = 7
  const noise = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 1073741823.5 - 1
  }
  const make = () => {
    const bands = [60, 120, 240, 480, 960, 1920, 3840, 7680]
      .map((hz, i) => ({ filter: Biquad.bandpass(rate, hz, 1.4), level: Math.sqrt(1 / hz) * 0.65 ** i * 20 }))
    const extra = boostHz > 0 ? Biquad.bandpass(rate, boostHz, 2.5) : null
    const extraLevel = boostHz > 0 ? Math.sqrt(1 / boostHz) * 20 * boost : 0
    return Float32Array.from({ length: seconds * rate }, () => {
      const x = noise()
      let y = extra ? extra.tick(x) * extraLevel : 0
      for (const { filter, level } of bands) y += filter.tick(x) * level
      return y * gain
    })
  }
  const mid = make()
  const wide = make()
  return {
    left: mid.map((m, i) => m + wide[i] * side),
    right: mid.map((m, i) => m - wide[i] * side),
  }
}

const measure = (options?: Parameters<typeof song>[1], seconds = 6) => {
  const { left, right } = song(seconds, options)
  return measureTone(left, right, options?.rate ?? RATE)
}
const BALANCED: ToneMeasurement = { mudDb: -1, harshDb: -12, sideDb: -10 }

describe('tone measurement', () => {
  it('finds nothing wrong with a balanced song', () => {
    const { mud, harsh, width } = diagnose(measure(), -14, -2)
    expect({ mud, harsh, width }).toEqual({ mud: 'clean', harsh: 'smooth', width: 'good' })
  })
  it('hears a build-up around 300 Hz', () => {
    expect(diagnose(measure({ boostHz: 300, boost: 3 }), -14, -2)).toMatchObject({ mud: 'heavy', harsh: 'smooth' })
  })
  it('hears a build-up around 8 kHz', () => {
    expect(diagnose(measure({ boostHz: 8000, boost: 4 }), -14, -2)).toMatchObject({ mud: 'clean', harsh: 'harsh' })
  })
  it('tells wide, narrow and mono apart', () => {
    const width = (side: number) => diagnose(measure({ side }), -14, -2).width
    expect([width(0.4), width(0.05), width(0)]).toEqual(['good', 'narrow', 'mono'])
  })
  it('gives the same answer at any level and nearly the same at any sample rate', () => {
    const loud = measure({ gain: 0.3 })
    const quiet = measure({ gain: 0.003 })
    const fast = measure({ rate: 96000 })
    for (const key of ['mudDb', 'harshDb', 'sideDb'] as const) {
      expect(quiet[key]).toBeCloseTo(loud[key], 1)
      expect(Math.abs(fast[key] - loud[key])).toBeLessThan(1.5)
    }
  })
  it('ignores long silence around the music', () => {
    const { left, right } = song(4)
    const pad = (x: Float32Array) => {
      const out = new Float32Array(x.length * 3)
      out.set(x, x.length)
      return out
    }
    const padded = measureTone(pad(left), pad(right), RATE)
    expect(Math.abs(padded.mudDb - measureTone(left, right, RATE).mudDb)).toBeLessThan(1)
  })
  it('stays finite for silence and for less than one frame', () => {
    for (const length of [100, 48000]) {
      const empty = new Float32Array(length)
      for (const value of Object.values(measureTone(empty, empty, RATE))) expect(Number.isFinite(value)).toBe(true)
    }
  })
  it('takes no longer for a long song', () => {
    const minutes = (n: number) => {
      const x = new Float32Array(n * 60 * RATE).map((_, i) => Math.sin(i * 0.05) * 0.2)
      const start = performance.now()
      measureTone(x, x, RATE)
      return performance.now() - start
    }
    minutes(1) // warm up
    // Generous, since build machines vary: it runs beside a load that takes seconds.
    expect(minutes(10)).toBeLessThan(500)
  })
})

describe('diagnosis', () => {
  it('compares loudness with -14 LUFS and checks the peaks', () => {
    const loudness = (lufs: number, peak = -2) => diagnose(BALANCED, lufs, peak).loudness
    expect([loudness(-14.5), loudness(-19), loudness(-9), loudness(-14, 0.4)]).toEqual(['good', 'quiet', 'loud', 'peaks'])
  })
  it('leaves the tone of a balanced song alone', () => {
    expect(diagnose(BALANCED, -20, -3).recommendedParams).toEqual(NEUTRAL_SETTINGS)
  })
  it('corrects more when the problem is bigger, and always acts on what it reports', () => {
    const fix = (tone: Partial<ToneMeasurement>) => diagnose({ ...BALANCED, ...tone }, -14, -2).recommendedParams
    expect(fix({ mudDb: 2.1 }).mudDb).toBeLessThan(0)
    expect(fix({ mudDb: 6 }).mudDb).toBeLessThan(fix({ mudDb: 2.1 }).mudDb)
    expect(fix({ harshDb: -5.9 }).deEss).toBeGreaterThan(0.2)
    expect(fix({ harshDb: -2 }).deEss).toBeGreaterThan(fix({ harshDb: -5.9 }).deEss)
    expect(fix({ sideDb: -18.1 }).widthDb).toBeGreaterThan(0)
  })
  it('does not pretend to widen a mono song', () => {
    expect(diagnose({ ...BALANCED, sideDb: -60 }, -14, -2)).toMatchObject({ width: 'mono', recommendedParams: { widthDb: 0 } })
  })
  it('never leaves the slider ranges', () => {
    const { recommendedParams } = diagnose({ mudDb: 90, harshDb: 90, sideDb: -39 }, 3, 6)
    for (const key of Object.keys(LIMITS) as (keyof MasterSettings)[]) {
      expect(recommendedParams[key]).toBeGreaterThanOrEqual(LIMITS[key].min)
      expect(recommendedParams[key]).toBeLessThanOrEqual(LIMITS[key].max)
    }
  })
})
