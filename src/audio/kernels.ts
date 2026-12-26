/**
 * Sample-level DSP with no Web Audio dependency, shared by the AudioWorklets,
 * the analysis worker and the unit tests, so all three behave identically.
 */

export const dbToGain = (db: number) => 10 ** (db / 20)
export const gainToDb = (gain: number) => 20 * Math.log10(Math.max(gain, 1e-9))

/** Biquad in transposed direct form II, normalised so a0 = 1. */
export class Biquad {
  private z1 = 0
  private z2 = 0
  constructor(
    private readonly b0: number,
    private readonly b1: number,
    private readonly b2: number,
    private readonly a1: number,
    private readonly a2: number,
  ) {}

  tick(x: number): number {
    const y = this.b0 * x + this.z1
    this.z1 = this.b1 * x - this.a1 * y + this.z2
    this.z2 = this.b2 * x - this.a2 * y
    return y
  }

  /** Band-pass with 0 dB gain at the centre (RBJ cookbook). */
  static bandpass(sampleRate: number, freq: number, q: number): Biquad {
    const w = (2 * Math.PI * freq) / sampleRate
    const alpha = Math.sin(w) / (2 * q)
    const a0 = 1 + alpha
    return new Biquad(alpha / a0, 0, -alpha / a0, (-2 * Math.cos(w)) / a0, (1 - alpha) / a0)
  }
}

export const DEESS_LOW_HZ = 6500
export const DEESS_HIGH_HZ = 10000

/**
 * Dynamic bell between 6.5 and 10 kHz with zero latency.
 *
 * The threshold follows the song's own level: the band is compared with a slow
 * full-range average, so quiet and loud uploads are treated alike. Adding
 * (g - 1) * bandpass(x) to x is exactly a peaking cut, with no crossover phase.
 */
export class DeEsser {
  private readonly bands: [Biquad, Biquad]
  private readonly attack: number
  private readonly release: number
  private readonly slow: number
  private bandEnergy = 0
  private fullEnergy = 0
  /** Deepest cut since this was last reset, in dB (positive). */
  reductionDb = 0

  constructor(sampleRate: number) {
    const centre = Math.sqrt(DEESS_LOW_HZ * DEESS_HIGH_HZ)
    const q = centre / (DEESS_HIGH_HZ - DEESS_LOW_HZ)
    this.bands = [Biquad.bandpass(sampleRate, centre, q), Biquad.bandpass(sampleRate, centre, q)]
    const coef = (seconds: number) => 1 - Math.exp(-1 / (seconds * sampleRate))
    this.attack = coef(0.001)
    this.release = coef(0.06)
    this.slow = coef(0.3)
  }

  process(inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array, amount: number): void {
    const threshold = -16 - 8 * amount
    const maxCut = 12 * amount
    for (let i = 0; i < inL.length; i++) {
      const l = inL[i]
      const r = inR[i]
      const bl = this.bands[0].tick(l)
      const br = this.bands[1].tick(r)
      const band = Math.max(bl * bl, br * br)
      const full = Math.max(l * l, r * r)
      this.bandEnergy += (band - this.bandEnergy) * (band > this.bandEnergy ? this.attack : this.release)
      this.fullEnergy += (full - this.fullEnergy) * this.slow

      const over = 10 * Math.log10((this.bandEnergy + 1e-12) / (this.fullEnergy + 1e-8)) - threshold
      let g = 0
      if (over > 0 && maxCut > 0) {
        const cut = Math.min(maxCut, over * 0.75) // 4:1
        if (cut > this.reductionDb) this.reductionDb = cut
        g = dbToGain(-cut) - 1
      }
      outL[i] = l + g * bl
      outR[i] = r + g * br
    }
  }
}

const TP_TAPS = 24
const TP_HALF = TP_TAPS / 2
/** Interpolators for the points 1/4, 1/2 and 3/4 of the way between samples. */
const TP_PHASES = [0.25, 0.5, 0.75].map((fraction) => {
  const taps = new Float64Array(TP_TAPS)
  let sum = 0
  for (let k = 0; k < TP_TAPS; k++) {
    const t = TP_HALF - k - fraction
    taps[k] = (Math.sin(Math.PI * t) / (Math.PI * t)) * (0.5 + 0.5 * Math.cos((Math.PI * t) / TP_HALF))
    sum += taps[k]
  }
  return taps.map((v) => v / sum)
})

/** An interpolated point can exceed the largest nearby sample by at most this factor. */
const TP_BOUND = Math.max(...TP_PHASES.map((taps) => taps.reduce((sum, v) => sum + Math.abs(v), 0)))

/** Running 4x-oversampled peak of one channel, TP_HALF samples behind the input. */
class TruePeakDetector {
  private readonly history = new Float64Array(TP_TAPS * 2)
  private pos = 0
  private sinceLoud = TP_TAPS

  /** Peaks that cannot reach `floor` are reported from the samples alone, which is much cheaper. */
  tick(x: number, floor = 0): number {
    this.sinceLoud = Math.abs(x) * TP_BOUND >= floor ? 0 : this.sinceLoud + 1
    this.pos = this.pos === 0 ? TP_TAPS - 1 : this.pos - 1
    const h = this.history
    const p = this.pos
    h[p] = x
    h[p + TP_TAPS] = x
    let peak = Math.max(Math.abs(h[p + TP_HALF]), Math.abs(h[p + TP_HALF - 1]))
    if (this.sinceLoud >= TP_TAPS) return peak
    for (const taps of TP_PHASES) {
      let sum = 0
      for (let k = 0; k < TP_TAPS; k++) sum += taps[k] * h[p + k]
      const a = Math.abs(sum)
      if (a > peak) peak = a
    }
    return peak
  }
}

/** Moving the gain reshapes the wave a little between samples; aiming 0.3 dB lower absorbs that. */
const TP_MARGIN = dbToGain(-0.3)

/**
 * Look-ahead brickwall limiter driven by true peaks.
 *
 * A sliding minimum finds the gain each upcoming peak needs, and a moving
 * average shorter than that window turns it into a click-free ramp that has
 * fully arrived when the peak does. No sample can pass the ceiling. Peaks
 * between samples hold it too for music; only near-white noise pushed 10 dB
 * into limiting has been seen to exceed it, by a few tenths of a dB.
 */
export class Limiter {
  readonly latency: number
  private readonly window: number
  private readonly box: Float64Array
  private readonly delayL: Float64Array
  private readonly delayR: Float64Array
  private readonly dequeGain: Float64Array
  private readonly dequeTime: Float64Array
  private readonly peakL = new TruePeakDetector()
  private readonly peakR = new TruePeakDetector()
  private readonly release: number
  private head = 0
  private tail = 0
  private time = 0
  private held = 1
  private boxSum: number
  /** Deepest gain reduction since this was last reset, in dB (positive). */
  reductionDb = 0

  constructor(sampleRate: number) {
    this.window = Math.round(0.003 * sampleRate)
    this.box = new Float64Array(this.window - 1).fill(1)
    this.boxSum = this.box.length
    this.latency = this.window - 2 + TP_HALF
    this.delayL = new Float64Array(this.latency)
    this.delayR = new Float64Array(this.latency)
    this.dequeGain = new Float64Array(this.window + 1)
    this.dequeTime = new Float64Array(this.window + 1)
    this.release = 1 - Math.exp(-1 / (0.15 * sampleRate))
  }

  process(
    inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array,
    ceiling: number, inputGain = 1,
  ): void {
    const { box, delayL, delayR, dequeGain, dequeTime, window } = this
    const cap = dequeGain.length
    const aim = ceiling * TP_MARGIN
    let lowest = 1
    for (let i = 0; i < inL.length; i++) {
      const l = inL[i] * inputGain
      const r = inR[i] * inputGain
      const peak = Math.max(this.peakL.tick(l, aim), this.peakR.tick(r, aim))
      const need = peak > aim ? aim / peak : 1

      // Monotonic queue: the front is always the minimum over the window.
      while (this.head !== this.tail && dequeGain[(this.tail + cap - 1) % cap] >= need) {
        this.tail = (this.tail + cap - 1) % cap
      }
      dequeGain[this.tail] = need
      dequeTime[this.tail] = this.time
      this.tail = (this.tail + 1) % cap
      if (dequeTime[this.head] <= this.time - window) this.head = (this.head + 1) % cap

      this.held = Math.min(dequeGain[this.head], this.held + (1 - this.held) * this.release)
      const b = this.time % box.length
      this.boxSum += this.held - box[b]
      box[b] = this.held
      const gain = Math.min(1, this.boxSum / box.length)
      if (gain < lowest) lowest = gain

      const d = this.time % delayL.length
      const dl = delayL[d]
      const dr = delayR[d]
      delayL[d] = l
      delayR[d] = r
      outL[i] = dl * gain
      outR[i] = dr * gain
      this.time++
    }
    this.reductionDb = Math.max(this.reductionDb, -gainToDb(lowest))
  }
}

/** True peak of a window cut out of running audio, without the ringing the cut itself would cause. */
export function windowPeak(window: Float32Array): number {
  const detector = new TruePeakDetector()
  let peak = 0
  for (let i = 0; i < window.length; i++) {
    const value = detector.tick(window[i])
    if (i >= TP_TAPS && value > peak) peak = value
  }
  return peak
}

export function truePeakDb(left: Float32Array, right: Float32Array): number {
  let peak = 0
  for (const channel of [left, right]) {
    const detector = new TruePeakDetector()
    for (let i = 0; i < channel.length; i++) peak = Math.max(peak, detector.tick(channel[i], peak))
    for (let i = 0; i < TP_TAPS; i++) peak = Math.max(peak, detector.tick(0))
  }
  return gainToDb(peak)
}

interface FilterCoefficients {
  b: [number, number, number]
  a: [number, number, number]
}

/** BS.1770 K-weighting (high shelf, then high-pass), recomputed for any sample rate. */
export function kWeightingCoefficients(sampleRate: number): [FilterCoefficients, FilterCoefficients] {
  let k = Math.tan((Math.PI * 1681.974450955533) / sampleRate)
  let q = 0.7071752369554196
  const vh = 10 ** (3.999843853973347 / 20)
  const vb = vh ** 0.4996667741545416
  let a0 = 1 + k / q + k * k
  const shelf: FilterCoefficients = {
    b: [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0],
    a: [1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0],
  }
  k = Math.tan((Math.PI * 38.13547087602444) / sampleRate)
  q = 0.5003270373238773
  a0 = 1 + k / q + k * k
  return [shelf, { b: [1, -2, 1], a: [1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0] }]
}

const kWeighting = (sampleRate: number) =>
  kWeightingCoefficients(sampleRate).map(({ b, a }) => new Biquad(b[0], b[1], b[2], a[1], a[2]))

/** Loudness of a K-weighted mean square, summed over the channels. */
export const energyToLufs = (energy: number) => -0.691 + 10 * Math.log10(energy)

/** Integrated loudness (ITU-R BS.1770-4, both gates) of a stereo signal. */
export function integratedLufs(left: Float32Array, right: Float32Array, sampleRate: number): number {
  const hop = Math.round(sampleRate * 0.1)
  const hops = Math.floor(left.length / hop)
  const energy = new Float64Array(hops)
  for (const channel of [left, right]) {
    const [shelf, highpass] = kWeighting(sampleRate)
    for (let h = 0; h < hops; h++) {
      let sum = 0
      for (let i = h * hop; i < (h + 1) * hop; i++) {
        const y = highpass.tick(shelf.tick(channel[i]))
        sum += y * y
      }
      energy[h] += sum / hop
    }
  }
  const blocks: number[] = []
  for (let h = 0; h + 4 <= hops; h++) {
    blocks.push((energy[h] + energy[h + 1] + energy[h + 2] + energy[h + 3]) / 4)
  }
  const loudness = energyToLufs
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
  const audible = blocks.filter((e) => e > 0 && loudness(e) > -70)
  if (audible.length === 0) return -Infinity
  const gate = loudness(mean(audible)) - 10
  return loudness(mean(audible.filter((e) => loudness(e) > gate)))
}

/** Peak envelope for drawing, one value from 0 to 1 per column. */
export function peakEnvelope(left: Float32Array, right: Float32Array, columns: number): Float32Array {
  const out = new Float32Array(columns)
  const step = left.length / columns
  for (let c = 0; c < columns; c++) {
    let peak = 0
    const end = Math.min(left.length, Math.floor((c + 1) * step))
    for (let i = Math.floor(c * step); i < end; i++) {
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
    }
    out[c] = peak
  }
  return out
}

export interface LoudnessSolution {
  makeupDb: number
  lufs: number
  left: Float32Array
  right: Float32Array
}

const MAX_OVERDRIVE_DB = 9

/**
 * Finds the gain into the limiter that lands the limited result on the target.
 * Limiting lowers loudness, so one subtraction is not enough. The push is
 * capped: past that point a very dynamic song only gets more distorted.
 */
export function solveMakeup(
  left: Float32Array, right: Float32Array, sampleRate: number, targetLufs: number, ceiling: number,
): LoudnessSolution {
  const start = integratedLufs(left, right, sampleRate)
  const outL = new Float32Array(left.length)
  const outR = new Float32Array(left.length)
  if (!Number.isFinite(start)) return { makeupDb: 0, lufs: start, left: outL, right: outR }

  const base = targetLufs - start
  let makeupDb = base
  let lufs = start
  for (let pass = 0; ; pass++) {
    new Limiter(sampleRate).process(left, right, outL, outR, ceiling, dbToGain(makeupDb))
    lufs = integratedLufs(outL, outR, sampleRate)
    const error = targetLufs - lufs
    const next = Math.min(base + MAX_OVERDRIVE_DB, makeupDb + error * 1.3)
    if (Math.abs(error) < 0.1 || pass === 6 || Math.abs(next - makeupDb) < 0.01) break
    makeupDb = next
  }
  return { makeupDb, lufs, left: outL, right: outR }
}
