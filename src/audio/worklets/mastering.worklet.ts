import { DeEsser, Limiter, dbToGain } from '../kernels'

declare const sampleRate: number
declare function registerProcessor(name: string, processor: unknown): void
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}

type Params = Record<string, Float32Array>

/** Reports gain reduction about 50 times a second, for the live meters. */
const REPORT_BLOCKS = Math.round(sampleRate / 128 / 50)

abstract class ReductionProcessor extends AudioWorkletProcessor {
  private blocks = 0

  protected report(source: { reductionDb: number }): void {
    if (++this.blocks < REPORT_BLOCKS) return
    this.blocks = 0
    this.port.postMessage(source.reductionDb)
    source.reductionDb = 0
  }
}

const silence = new Float32Array(128)

class DeEsserProcessor extends ReductionProcessor {
  static parameterDescriptors = [{ name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]
  private readonly deEsser = new DeEsser(sampleRate)

  process([input]: Float32Array[][], [output]: Float32Array[][], params: Params): boolean {
    const l = input[0] ?? silence
    this.deEsser.process(l, input[1] ?? l, output[0], output[1], params.amount[0])
    this.report(this.deEsser)
    return true
  }
}

class LimiterProcessor extends ReductionProcessor {
  static parameterDescriptors = [{ name: 'ceiling', defaultValue: -1, minValue: -24, maxValue: 0, automationRate: 'k-rate' }]
  private readonly limiter = new Limiter(sampleRate)

  process([input]: Float32Array[][], [output]: Float32Array[][], params: Params): boolean {
    const l = input[0] ?? silence
    this.limiter.process(l, input[1] ?? l, output[0], output[1], dbToGain(params.ceiling[0]))
    this.report(this.limiter)
    return true
  }
}

registerProcessor('suno-de-esser', DeEsserProcessor)
registerProcessor('suno-limiter', LimiterProcessor)
