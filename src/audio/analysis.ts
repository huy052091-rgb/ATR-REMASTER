import AnalysisWorker from './analysis.worker?worker'
import { renderChain } from './dspChain'
import type { ToneMeasurement } from './audioAnalyzer'
import { CEILING_DBTP, type MasterSettings } from './presets'
import { measureTruePeakDb } from './truePeak'

export interface WorkerRequest {
  left: Float32Array
  right: Float32Array
  sampleRate: number
  columns: number
  /** Present when the signal still has to be driven into the limiter. */
  limit?: { targetLufs: number; ceilingDb: number }
}

export interface WorkerResult {
  left: Float32Array
  right: Float32Array
  makeupDb: number
  lufs: number
  peaks: Float32Array
  /** Measured on a song as it was opened, not on a master. */
  tone: ToneMeasurement | null
}

export interface AnalysisResult {
  lufs: number
  truePeakDb: number
  peaks: Float32Array
}

export interface SourceAnalysis extends AnalysisResult {
  tone: ToneMeasurement
}

/** Limiter setup for one song, and the finished samples it gives. */
export interface Calibration extends AnalysisResult {
  /** Gain into the limiter that reaches the target. */
  makeupDb: number
  ceilingDb: number
  left: Float32Array
  right: Float32Array
}

const COLUMNS = 1200
/** Extra room when lowering the ceiling, so one correction is normally enough. */
const CORRECTION_DB = 0.05
const MAX_CORRECTIONS = 4

let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, { resolve(result: WorkerResult): void; reject(error: Error): void }>()

function runWorker(buffer: AudioBuffer, limit?: WorkerRequest['limit']): Promise<WorkerResult> {
  if (!worker) {
    worker = new AnalysisWorker()
    worker.onmessage = ({ data }: MessageEvent<{ id: number; result: WorkerResult }>) => {
      pending.get(data.id)?.resolve(data.result)
      pending.delete(data.id)
    }
    worker.onerror = (event) => {
      for (const job of pending.values()) job.reject(new Error(event.message || 'Analysis worker failed'))
      pending.clear()
      worker?.terminate()
      worker = null
    }
  }
  const request: WorkerRequest = {
    left: buffer.getChannelData(0),
    right: buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0),
    sampleRate: buffer.sampleRate,
    columns: COLUMNS,
    limit,
  }
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker!.postMessage({ ...request, id })
  })
}

export async function analyseBuffer(buffer: AudioBuffer): Promise<SourceAnalysis> {
  const { left, right, lufs, peaks, tone } = await runWorker(buffer)
  return { lufs, peaks, tone: tone!, truePeakDb: await measureTruePeakDb(left, right, buffer.sampleRate) }
}

/** Everything before the limiter. `extraFrames` makes room for the chain's delay. */
export const renderPreLimiter = (source: AudioBuffer, settings: MasterSettings, sourceLufs: number, extraFrames = 0) =>
  renderChain(source, { settings, sourceLufs, limiter: false }, extraFrames)

/**
 * Finds the makeup gain that lands on the loudness target, then measures the
 * result and lowers the limiter's ceiling until the true peak is within `limitDb`.
 */
export async function calibrate(preLimiter: AudioBuffer, targetLufs: number, limitDb = CEILING_DBTP): Promise<Calibration> {
  let ceilingDb = limitDb
  for (let pass = 0; ; pass++) {
    const result = await runWorker(preLimiter, { targetLufs, ceilingDb })
    const truePeakDb = await measureTruePeakDb(result.left, result.right, preLimiter.sampleRate)
    if (truePeakDb <= limitDb) return { ...result, truePeakDb, ceilingDb }
    if (pass === MAX_CORRECTIONS) throw new Error(`True peak stuck at ${truePeakDb.toFixed(2)} dBTP`)
    ceilingDb -= truePeakDb - limitDb + CORRECTION_DB
  }
}
