import { dbToGain } from './kernels'
import { CEILING_DBTP, NEUTRAL_SETTINGS, type MasterSettings } from './presets'
import workletUrl from './worklets/mastering.worklet.ts?worker&url'

/** Level every song is trimmed to first, so saturation does not depend on how loud the upload was. */
export const WORKING_LUFS = -18

/** The four tone filters, in chain order. */
const TONE_BANDS = [
  { key: 'mudDb', type: 'peaking', frequency: 300, Q: 0.9 },
  { key: 'lowDb', type: 'lowshelf', frequency: 90, Q: 0.707 },
  { key: 'presenceDb', type: 'peaking', frequency: 3000, Q: 0.8 },
  { key: 'airDb', type: 'highshelf', frequency: 12000, Q: 0.707 },
] as const
const WIDTH_HZ = 5000
const SMOOTHING_S = 0.02
/** WaveShaper clips outside [-1, 1]; this keeps 12 dB of headroom around it. */
const SHAPER_HEADROOM = 4

export interface MasteringChain {
  input: AudioNode
  output: AudioNode
  /** Moves the controls. Smoothed while playing, exact when `immediate`. */
  update(settings: MasterSettings, immediate?: boolean): void
  /** Drive into the limiter and the ceiling it holds. */
  setLimiter(makeupDb: number, ceilingDb: number): void
  onReduction(listener: (kind: 'deEss' | 'limiter', db: number) => void): void
}

export interface ChainOptions {
  settings: MasterSettings
  sourceLufs: number
  /** Off when measuring what reaches the limiter. */
  limiter?: boolean
}

export function loadWorklets(ctx: BaseAudioContext): Promise<void> {
  return ctx.audioWorklet.addModule(workletUrl)
}

function shaperCurve(drive: number): Float32Array<ArrayBuffer> {
  const points = 8193
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    const x = ((i * 2) / (points - 1) - 1) * SHAPER_HEADROOM
    curve[i] = (drive === 0 ? x : Math.tanh(drive * x) / drive) / SHAPER_HEADROOM
  }
  return curve
}

/**
 * Trim → mud cut and tone EQ → de-esser → mid/side width → warmth → makeup → limiter.
 * `loadWorklets` must have resolved for the same context.
 */
export function createMasteringChain(ctx: BaseAudioContext, options: ChainOptions): MasteringChain {
  const gain = (value = 1) => new GainNode(ctx, { gain: value })
    const stereo: AudioWorkletNodeOptions = { channelCount: 2, channelCountMode: 'explicit', outputChannelCount: [2] }

  const trim = Number.isFinite(options.sourceLufs) ? dbToGain(WORKING_LUFS - options.sourceLufs) : 1
  const input = new GainNode(ctx, { gain: trim, channelCount: 2, channelCountMode: 'explicit' })

  const tone = TONE_BANDS.map(({ key, ...band }) => ({ key, node: new BiquadFilterNode(ctx, band) }))
  const deEsser = new AudioWorkletNode(ctx, 'suno-de-esser', stereo)
  tone.reduce<AudioNode>((from, { node }) => from.connect(node), input).connect(deEsser)

  // Mid = (L + R) / 2, side = (L - R) / 2. Only the side gets the shelf, so
  // the mono sum of the song is left exactly as it was.
  const splitter = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
  const mid = gain(0.5)
  const side = gain()
  const sideR = gain(-0.5)
  const sideL = gain(0.5)
  const width = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: WIDTH_HZ })
  const sideInverted = gain(-1)
  const merger = new ChannelMergerNode(ctx, { numberOfInputs: 2 })
  deEsser.connect(splitter)
  splitter.connect(mid, 0)
  splitter.connect(mid, 1)
  splitter.connect(sideL, 0).connect(side)
  splitter.connect(sideR, 1).connect(side)
  side.connect(width)
  mid.connect(merger, 0, 0)
  mid.connect(merger, 0, 1)
  width.connect(merger, 0, 0)
  width.connect(sideInverted).connect(merger, 0, 1)

  // Clean and saturated copies go through equally oversampled shapers, so
  // they stay in phase and the warmth control is a plain blend.
  const toShaper = gain(1 / SHAPER_HEADROOM)
  const clean = new WaveShaperNode(ctx, { curve: shaperCurve(0), oversample: '4x' })
  const saturated = new WaveShaperNode(ctx, { curve: shaperCurve(1.6), oversample: '4x' })
  const cleanMix = gain()
  const saturatedMix = gain(0)
  const makeup = gain()
  merger.connect(toShaper)
  toShaper.connect(clean).connect(cleanMix).connect(makeup)
  toShaper.connect(saturated).connect(saturatedMix).connect(makeup)

  let limiter: AudioWorkletNode | null = null
  if (options.limiter !== false) {
    limiter = new AudioWorkletNode(ctx, 'suno-limiter', { ...stereo, parameterData: { ceiling: CEILING_DBTP } })
    makeup.connect(limiter)
  }

  const move = (param: AudioParam, value: number, immediate: boolean) => {
    if (immediate) param.value = value
    else param.setTargetAtTime(value, ctx.currentTime, SMOOTHING_S)
  }

  const chain: MasteringChain = {
    input,
    output: limiter ?? makeup,
    update(s, immediate = false) {
      for (const { key, node } of tone) move(node.gain, s[key], immediate)
      move(deEsser.parameters.get('amount')!, s.deEss, immediate)
      move(width.gain, s.widthDb, immediate)
      move(cleanMix.gain, SHAPER_HEADROOM * (1 - s.warmth), immediate)
      move(saturatedMix.gain, SHAPER_HEADROOM * s.warmth, immediate)
    },
    setLimiter(makeupDb, ceilingDb) {
      move(makeup.gain, dbToGain(makeupDb), false)
      if (limiter) move(limiter.parameters.get('ceiling')!, ceilingDb, false)
    },
    onReduction(listener) {
      deEsser.port.onmessage = (e: MessageEvent<number>) => listener('deEss', e.data)
      if (limiter) limiter.port.onmessage = (e: MessageEvent<number>) => listener('limiter', e.data)
    },
  }
  chain.update(options.settings, true)
  return chain
}

/** Combined response of the tone filters in dB, for drawing. */
export function toneResponseDb(settings: MasterSettings, frequencies: Float32Array<ArrayBuffer>, sampleRate: number): Float32Array {
  const ctx = new OfflineAudioContext(1, 1, sampleRate)
  const total = new Float32Array(frequencies.length)
  const magnitude = new Float32Array(frequencies.length)
  const phase = new Float32Array(frequencies.length)
  for (const { key, ...band } of TONE_BANDS) {
    new BiquadFilterNode(ctx, { ...band, gain: settings[key] }).getFrequencyResponse(frequencies, magnitude, phase)
    for (let i = 0; i < total.length; i++) total[i] += 20 * Math.log10(magnitude[i])
  }
  return total
}

/** Runs a whole song through the chain faster than real time. */
export async function renderChain(source: AudioBuffer, options: ChainOptions, extraFrames = 0): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, source.length + extraFrames, source.sampleRate)
  await loadWorklets(ctx)
  const chain = createMasteringChain(ctx, options)
  const node = new AudioBufferSourceNode(ctx, { buffer: source })
  node.connect(chain.input)
  chain.output.connect(ctx.destination)
  node.start()
  return ctx.startRendering()
}

const latencyCache = new Map<number, Promise<number>>()

/**
 * Chain delay in frames. It is measured with an impulse instead of assumed,
 * because the WaveShaper oversampling delay differs between browsers.
 */
export function measureChainLatency(sampleRate: number): Promise<number> {
  let latency = latencyCache.get(sampleRate)
  if (!latency) {
    latency = (async () => {
      const at = 1024
      const impulse = new AudioBuffer({ length: 8192, numberOfChannels: 2, sampleRate })
      impulse.getChannelData(0)[at] = 0.25
      impulse.getChannelData(1)[at] = 0.25
      const out = (await renderChain(impulse, { settings: NEUTRAL_SETTINGS, sourceLufs: WORKING_LUFS })).getChannelData(0)
      let peak = 0
      for (let i = 1; i < out.length; i++) if (Math.abs(out[i]) > Math.abs(out[peak])) peak = i
      return Math.max(0, peak - at)
    })()
    latencyCache.set(sampleRate, latency)
    latency.catch(() => latencyCache.delete(sampleRate))
  }
  return latency
}
