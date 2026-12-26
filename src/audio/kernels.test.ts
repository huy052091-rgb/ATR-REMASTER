import { describe, expect, it } from 'vitest'
import { matchGains } from './abPlayer'
import { sniffSampleRate } from './decode'
import { DeEsser, Limiter, dbToGain, gainToDb, integratedLufs, solveMakeup, truePeakDb } from './kernels'
import { PRESETS } from './presets'
import { encodeWav24 } from './wavExport'

const SR = 48000
const sine = (freq: number, amp: number, seconds: number, sr = SR, phase = 0) =>
  Float32Array.from({ length: Math.round(seconds * sr) }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / sr + phase))
const rms = (x: Float32Array, from: number) => Math.sqrt(x.subarray(from).reduce((s, v) => s + v * v, 0) / (x.length - from))

/** Deterministic bursty noise plus bass, a rough stand-in for a song. */
function song(seconds: number): Float32Array {
  let seed = 1
  let soft = 0
  return Float32Array.from({ length: seconds * SR }, (_, i) => {
    seed = (seed * 48271) % 2147483647
    const beat = Math.exp(-((i % (SR / 2)) / SR) * 12)
    soft += (seed / 1073741824 - 1 - soft) * 0.6 // music has little energy near 24 kHz
    return 0.5 * beat * soft + 0.25 * Math.sin((2 * Math.PI * 60 * i) / SR)
  })
}

/** Independent, much longer interpolator to check the limiter's own peak detector against. */
function referencePeakDb(x: Float32Array): number {
  const half = 128
  let peak = 0
  for (const fraction of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
    const taps = Array.from({ length: half * 2 }, (_, k) => {
      const t = k - half + 1 - fraction
      return (Math.sin(Math.PI * t) / (Math.PI * t)) * Math.cos((Math.PI * t) / (2 * half)) ** 2
    })
    for (let i = half; i < x.length - half; i++) {
      let sum = 0
      for (let k = 0; k < taps.length; k++) sum += taps[k] * x[i + k - half + 1]
      peak = Math.max(peak, Math.abs(sum))
    }
  }
  return gainToDb(peak)
}

describe('integratedLufs', () => {
  it.each([44100, 48000])('reads -23 LUFS for the EBU 3341 reference tone at %i Hz', (sr) => {
    const tone = sine(1000, dbToGain(-23), 20, sr)
    expect(integratedLufs(tone, tone, sr)).toBeCloseTo(-23, 1)
  })
  it('gates out silence', () => {
    const tone = sine(1000, dbToGain(-23), 10)
    const padded = new Float32Array(tone.length * 2)
    padded.set(tone)
    expect(integratedLufs(padded, padded, SR)).toBeCloseTo(-23, 0)
  })
  it('returns -Infinity for silence', () => {
    expect(integratedLufs(new Float32Array(SR), new Float32Array(SR), SR)).toBe(-Infinity)
  })
})

describe('truePeakDb', () => {
  it('sees the peak between samples', () => {
    const tone = sine(SR / 4, 1, 0.5, SR, Math.PI / 4)
    expect(Math.max(...tone)).toBeLessThan(0.71)
    expect(truePeakDb(tone, tone)).toBeGreaterThan(-0.3)
  })
})

describe('Limiter', () => {
  const drive = (db: number) => {
    const x = song(4)
    const l = new Float32Array(x.length)
    new Limiter(SR).process(x, x, l, new Float32Array(x.length), dbToGain(-1), dbToGain(db))
    return l
  }
  it('never lets a sample past the ceiling, even driven 12 dB too hard', () => {
    expect(drive(12).reduce((p, v) => Math.max(p, Math.abs(v)), 0)).toBeLessThanOrEqual(dbToGain(-1))
  })
  it('holds the true-peak ceiling at a normal 6 dB drive', () => {
    expect(referencePeakDb(drive(6).subarray(0, SR))).toBeLessThan(-1)
  })
  it('only delays a signal below the ceiling', () => {
    const x = sine(440, 0.3, 0.2)
    const l = new Float32Array(x.length)
    const limiter = new Limiter(SR)
    limiter.process(x, x, l, new Float32Array(x.length), dbToGain(-1))
    for (let i = limiter.latency; i < x.length; i++) expect(l[i]).toBeCloseTo(x[i - limiter.latency], 6)
  })
})

describe('DeEsser', () => {
  const run = (x: Float32Array, amount: number) => {
    const out = new Float32Array(x.length)
    new DeEsser(SR).process(x, x, out, new Float32Array(x.length), amount)
    return out
  }
  it('cuts harsh 8 kHz energy, equally for quiet and loud songs', () => {
    const cut = [0.5, 0.05].map((amp) => {
      const x = sine(8062, amp, 1)
      return gainToDb(rms(run(x, 1), SR / 2) / rms(x, SR / 2))
    })
    expect(cut[0]).toBeLessThan(-10)
    expect(cut[1]).toBeCloseTo(cut[0], 1)
  })
  it('leaves low-frequency material and amount 0 alone', () => {
    const low = sine(200, 0.5, 1)
    expect(gainToDb(rms(run(low, 1), SR / 2) / rms(low, SR / 2))).toBeCloseTo(0, 1)
    const high = sine(8062, 0.5, 0.1)
    expect(run(high, 0)).toEqual(high)
  })
})

describe('solveMakeup', () => {
  it.each(PRESETS.map((p) => [p.name, p.settings.targetLufs] as const))('%s lands on %d LUFS under -1 dBTP', (_, target) => {
    const x = song(6)
    const solved = solveMakeup(x, x, SR, target, dbToGain(-1))
    expect(Math.abs(solved.lufs - target)).toBeLessThan(0.2)
    expect(truePeakDb(solved.left, solved.right)).toBeLessThan(-0.95)
  })
})

describe('matchGains', () => {
  it('turns the louder version down and never boosts', () => {
    expect(gainToDb(matchGains(-14, -9).wet)).toBeCloseTo(-5)
    expect(matchGains(-14, -9).dry).toBe(1)
    expect(gainToDb(matchGains(-10, -16).dry)).toBeCloseTo(-6)
  })
})

describe('WAV', () => {
  it('writes a valid 24-bit header and samples', () => {
    const wav = encodeWav24(Float32Array.of(9, 0.5, -1), Float32Array.of(9, 0, 1), 44100, 1, () => 0.5)
    const view = new DataView(wav)
    expect(wav.byteLength).toBe(44 + 12)
    expect(view.getUint16(34, true)).toBe(24)
    expect(view.getUint32(40, true)).toBe(12)
    expect(view.getInt32(43, true) >> 8).toBe(4194304)
    expect(view.getInt32(49, true) >> 8).toBe(-8388607)
    expect(sniffSampleRate(wav)).toBe(44100)
  })
})
