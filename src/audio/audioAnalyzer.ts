/**
 * Finds the four usual problems of a generated song and suggests settings for
 * them. Everything is a ratio inside the song, so its level does not matter.
 * No Web Audio here: this runs in the analysis worker and in the unit tests.
 */
import { CEILING_DBTP, LIMITS, NEUTRAL_SETTINGS, type MasterSettings } from './presets'

export interface ToneMeasurement {
  /** 250 to 350 Hz against the octaves on either side, in dB. */
  mudDb: number
  /** 6.5 to 10 kHz against 250 Hz to 4 kHz, in dB. */
  harshDb: number
  /** Side against mid above 200 Hz, in dB. Very low for a mono song. */
  sideDb: number
}

export interface Diagnosis {
  mud: 'clean' | 'slight' | 'heavy'
  harsh: 'smooth' | 'harsh'
  /** A mono song has no side signal, so no control here can widen it. */
  width: 'good' | 'narrow' | 'mono'
  loudness: 'good' | 'quiet' | 'loud' | 'peaks'
  /** Loudness of the song above the streaming level, in dB. */
  gapDb: number
  recommendedParams: MasterSettings
}

export const STREAMING_LUFS = -14

/**
 * Limits taken from 40 Suno songs and 40 songs made by people, all 48 kHz stereo.
 * About one in six of the latter is over the first mud limit and one in eight over
 * the harshness limit.
 */
const SLIGHT_MUD_DB = 2
const HEAVY_MUD_DB = 5
const HARSH_DB = -6
const NARROW_DB = -18
const MONO_DB = -40
const LOUDNESS_TOLERANCE_DB = 1

/** The scan looks at this many moments spread over the song, so a long song takes no longer. */
const FRAMES = 300
/** Moments quieter than this share of the average power say nothing about the tone. */
const QUIET = 0.05
/** Bands quieter than this below the whole song count as this quiet, so an empty one cannot distort a ratio. */
const FLOOR_DB = -60

/** In-place radix-2 FFT with its tables prepared once. */
function createFft(size: number): (re: Float64Array, im: Float64Array) => void {
  const cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / size))
  const sin = Float64Array.from({ length: size / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / size))
  const reversed = new Uint32Array(size)
  for (let i = 1; i < size; i++) reversed[i] = (reversed[i >> 1] >> 1) | (i & 1 ? size >> 1 : 0)
  return (re, im) => {
    for (let i = 0; i < size; i++) {
      const j = reversed[i]
      if (j <= i) continue
      const r = re[i]
      const m = im[i]
      re[i] = re[j]
      im[i] = im[j]
      re[j] = r
      im[j] = m
    }
    for (let half = 1; half < size; half *= 2) {
      const stride = size / (half * 2)
      for (let start = 0; start < size; start += half * 2) {
        for (let k = 0; k < half; k++) {
          const a = start + k
          const b = a + half
          const r = re[b] * cos[k * stride] - im[b] * sin[k * stride]
          const m = re[b] * sin[k * stride] + im[b] * cos[k * stride]
          re[b] = re[a] - r
          im[b] = im[a] - m
          re[a] += r
          im[a] += m
        }
      }
    }
  }
}

/** Average mid and side power spectra over the parts of the song that are not quiet. */
function averageSpectra(left: Float32Array, right: Float32Array, sampleRate: number) {
  const size = sampleRate > 64000 ? 8192 : 4096
  const fft = createFft(size)
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const frames: { mid: Float64Array; side: Float64Array; power: number }[] = []
  const count = Math.min(FRAMES, Math.max(1, Math.floor(left.length / size)))
  for (let f = 0; f < count; f++) {
    const start = count === 1 ? 0 : Math.floor((f * (left.length - size)) / (count - 1))
    // Mid goes in as the real part and side as the imaginary one: two spectra from one transform.
    for (let i = 0; i < size; i++) {
      const l = left[start + i] ?? 0
      const r = right[start + i] ?? 0
      re[i] = ((l + r) / 2) * window[i]
      im[i] = ((l - r) / 2) * window[i]
    }
    fft(re, im)
    const mid = new Float64Array(size / 2)
    const side = new Float64Array(size / 2)
    let power = 0
    for (let k = 1; k < size / 2; k++) {
      const n = size - k
      mid[k] = ((re[k] + re[n]) ** 2 + (im[k] - im[n]) ** 2) / 4
      side[k] = ((im[k] + im[n]) ** 2 + (re[n] - re[k]) ** 2) / 4
      power += mid[k] + side[k]
    }
    frames.push({ mid, side, power })
  }
  const gate = (QUIET * frames.reduce((sum, { power }) => sum + power, 0)) / frames.length
  const mid = new Float64Array(size / 2)
  const side = new Float64Array(size / 2)
  for (const frame of frames) {
    if (frame.power < gate) continue
    for (let k = 1; k < size / 2; k++) {
      mid[k] += frame.mid[k]
      side[k] += frame.side[k]
    }
  }
  return { mid, side, binHz: sampleRate / size }
}

export function measureTone(left: Float32Array, right: Float32Array, sampleRate: number): ToneMeasurement {
  const { mid, side, binHz } = averageSpectra(left, right, sampleRate)
  const sum = (spectrum: Float64Array, from: number, to: number) => {
    let total = 0
    for (let k = Math.ceil(from / binHz); k < Math.min(to / binHz, spectrum.length); k++) total += spectrum[k]
    return total
  }
  const whole = sum(mid, 20, 20000) + sum(side, 20, 20000)
  if (whole === 0) return { mudDb: 0, harshDb: FLOOR_DB, sideDb: FLOOR_DB }
  const ratioDb = (a: number, b: number) => Math.max(FLOOR_DB, 10 * Math.log10(a / b))
  /** Power per octave, so bands of different widths can be compared. */
  const level = (from: number, to: number) =>
    ratioDb((sum(mid, from, to) + sum(side, from, to)) / Math.log2(to / from), whole)
  return {
    mudDb: level(250, 350) - (level(120, 200) + level(500, 1000)) / 2,
    harshDb: level(6500, 10000) - level(250, 4000),
    sideDb: ratioDb(sum(side, 200, 16000), sum(mid, 200, 16000) || Number.MIN_VALUE),
  }
}

/** Straight line through two points, held flat outside them. */
const ramp = (x: number, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number]) =>
  y0 + (y1 - y0) * Math.min(1, Math.max(0, (x - x0) / (x1 - x0)))

const toStep = (key: keyof MasterSettings, value: number) => {
  const steps = Math.round(1 / LIMITS[key].step)
  return Math.round(value * steps) / steps + 0 // adding zero turns a rounded −0 into 0
}

/** Moves each control by how far the song is off. A balanced song gets no tone change at all. */
function recommend({ mudDb, harshDb, sideDb }: ToneMeasurement): MasterSettings {
  const deEss = ramp(harshDb, [-9, 0], [0, 0.75])
  return {
    ...NEUTRAL_SETTINGS,
    targetLufs: STREAMING_LUFS,
    mudDb: toStep('mudDb', ramp(mudDb, [1, 0], [6, -5])),
    deEss: toStep('deEss', deEss),
    // Rounds the edge that is left after the de-esser.
    warmth: toStep('warmth', deEss * 0.4),
    widthDb: sideDb < MONO_DB ? 0 : toStep('widthDb', ramp(sideDb, [-26, 4], [-15, 0])),
  }
}

export function diagnose(tone: ToneMeasurement, lufs: number, truePeakDb: number): Diagnosis {
  const gapDb = lufs - STREAMING_LUFS
  return {
    mud: tone.mudDb > HEAVY_MUD_DB ? 'heavy' : tone.mudDb > SLIGHT_MUD_DB ? 'slight' : 'clean',
    harsh: tone.harshDb > HARSH_DB ? 'harsh' : 'smooth',
    width: tone.sideDb < MONO_DB ? 'mono' : tone.sideDb < NARROW_DB ? 'narrow' : 'good',
    loudness:
      gapDb < -LOUDNESS_TOLERANCE_DB ? 'quiet'
      : gapDb > LOUDNESS_TOLERANCE_DB ? 'loud'
      : truePeakDb > CEILING_DBTP ? 'peaks'
      : 'good',
    gapDb,
    recommendedParams: recommend(tone),
  }
}
