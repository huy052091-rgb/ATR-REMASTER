import { gainToDb, truePeakDb } from './kernels'

const OVERSAMPLING = 4
/** Source samples on each side that shape an interpolated point. */
const REACH = 32
/** Songs are measured in pieces: at 4x, four minutes of stereo would take about 370 MB at once. */
const CHUNK_SECONDS = 10

/** Interpolation low-pass for a zero-stuffed signal: a Hann-windowed sinc at the original Nyquist. */
export function interpolationFilter(): Float32Array<ArrayBuffer> {
  const centre = REACH * OVERSAMPLING
  return Float32Array.from({ length: centre * 2 + 1 }, (_, i) => {
    const t = (i - centre) / OVERSAMPLING
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t)
    return sinc * (0.5 + 0.5 * Math.cos((Math.PI * t) / REACH))
  })
}

/** Copies frames [from, to) of `source` into every fourth sample of `target`; frames outside the song are silent. */
export function zeroStuff(source: Float32Array, from: number, to: number, target: Float32Array): void {
  for (let i = Math.max(from, 0); i < Math.min(to, source.length); i++) target[(i - from) * OVERSAMPLING] = source[i]
}

async function chunkPeak(channels: Float32Array[], sampleRate: number, from: number, to: number): Promise<number> {
  const rate = sampleRate * OVERSAMPLING
  const start = from - REACH
  const length = (to - from + 3 * REACH) * OVERSAMPLING
  const ctx = new OfflineAudioContext(channels.length, length, rate)

  // The zero-stuffed signal is already at the context's rate. Playing the song
  // as it is would leave the upsampling to the browser, and Chrome draws
  // straight lines between samples there, which can never reveal a hidden peak.
  const stuffed = new AudioBuffer({ length, numberOfChannels: channels.length, sampleRate: rate })
  channels.forEach((channel, c) => zeroStuff(channel, start, to + REACH, stuffed.getChannelData(c)))
  const taps = interpolationFilter()
  const response = new AudioBuffer({ length: taps.length, numberOfChannels: 1, sampleRate: rate })
  response.copyToChannel(taps, 0)

  const node = new AudioBufferSourceNode(ctx, { buffer: stuffed })
  node.connect(new ConvolverNode(ctx, { buffer: response, disableNormalization: true })).connect(ctx.destination)
  node.start()
  const output = await ctx.startRendering()

  // Skip the margin and the filter delay, where the cut edges ring.
  const first = 2 * REACH * OVERSAMPLING
  let peak = 0
  for (let c = 0; c < channels.length; c++) {
    const y = output.getChannelData(c)
    for (let i = first; i < first + (to - from) * OVERSAMPLING; i++) {
      const a = Math.abs(y[i])
      if (a > peak) peak = a
    }
  }
  return peak
}

/** Highest 4x-oversampled peak of a stereo signal in dBTP, after ITU-R BS.1770-4 annex 2. */
export async function measureTruePeakDb(left: Float32Array, right: Float32Array, sampleRate: number): Promise<number> {
  const channels = left === right ? [left] : [left, right]
  const step = CHUNK_SECONDS * sampleRate
  let peak = 0
  try {
    for (let from = 0; from < left.length; from += step) {
      peak = Math.max(peak, await chunkPeak(channels, sampleRate, from, Math.min(left.length, from + step)))
    }
  } catch (cause) {
    // Some browsers refuse contexts this fast; the limiter's own detector still works.
    if (!(cause instanceof DOMException && cause.name === 'NotSupportedError')) throw cause
    return truePeakDb(left, right)
  }
  return gainToDb(peak)
}
