import { energyToLufs, gainToDb, kWeightingCoefficients, windowPeak } from './kernels'

const MOMENTARY_S = 0.4
/** Enough new samples for one 60 Hz frame, with some left over for late frames. */
const PEAK_WINDOW = 2048

/** Live spectrum, momentary loudness and true peak of one point in the graph. It passes nothing on. */
export class SignalTap {
  readonly spectrum: AnalyserNode
  private readonly peaks: AnalyserNode[]
  private readonly weighted: AnalyserNode[]
  private readonly peakWindow = new Float32Array(PEAK_WINDOW)
  private readonly loudnessWindow: Float32Array<ArrayBuffer>
  private readonly momentary: number

  constructor(ctx: AudioContext, source: AudioNode) {
    this.momentary = Math.round(MOMENTARY_S * ctx.sampleRate)
    const loudnessSize = 2 ** Math.ceil(Math.log2(this.momentary))
    this.loudnessWindow = new Float32Array(loudnessSize)

    this.spectrum = new AnalyserNode(ctx, { fftSize: 8192, smoothingTimeConstant: 0.8, minDecibels: -100, maxDecibels: 0 })
    source.connect(this.spectrum)

    const split = (from: AudioNode, fftSize: number) => {
      const splitter = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
      from.connect(splitter)
      return [0, 1].map((channel) => {
        const analyser = new AnalyserNode(ctx, { fftSize })
        splitter.connect(analyser, channel)
        return analyser
      })
    }
    this.peaks = split(source, PEAK_WINDOW)
    const weighting = kWeightingCoefficients(ctx.sampleRate).map(({ b, a }) => new IIRFilterNode(ctx, { feedforward: b, feedback: a }))
    source.connect(weighting[0]).connect(weighting[1])
    this.weighted = split(weighting[1], loudnessSize)
  }

  /** Loudness of the last 400 ms, in LUFS. */
  momentaryLufs(): number {
    let energy = 0
    for (const analyser of this.weighted) {
      analyser.getFloatTimeDomainData(this.loudnessWindow)
      let sum = 0
      for (let i = this.loudnessWindow.length - this.momentary; i < this.loudnessWindow.length; i++) sum += this.loudnessWindow[i] ** 2
      energy += sum / this.momentary
    }
    return energyToLufs(energy)
  }

  /** Highest true peak of the last few milliseconds, in dBTP. */
  truePeakDb(): number {
    let peak = 0
    for (const analyser of this.peaks) {
      analyser.getFloatTimeDomainData(this.peakWindow)
      peak = Math.max(peak, windowPeak(this.peakWindow))
    }
    return gainToDb(peak)
  }
}
