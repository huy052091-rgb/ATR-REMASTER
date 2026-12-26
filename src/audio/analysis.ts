import { renderChain } from './dspChain'
import { CEILING_DBTP, type MasterSettings } from './presets'
import AnalysisWorker from './analysis.worker?worker'

export interface AnalysisRequest {
  left: Float32Array
  right: Float32Array
  sampleRate: number
  columns: number
  /** Present when the signal still has to be driven into the limiter. */
  limit?: { targetLufs: number; ceilingDb: number }
}

export interface AnalysisResult {
  /** Gain into the limiter that reaches the target. */
  makeupDb: number
  lufs: number
  truePeakDb: number
  peaks: Float32Array
}

const COLUMNS = 1200
let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, { resolve(result: AnalysisResult): void; reject(error: Error): void }>()

function analyse(request: AnalysisRequest): Promise<AnalysisResult> {
  if (!worker) {
    worker = new AnalysisWorker()
    worker.onmessage = ({ data }: MessageEvent<{ id: number; result: AnalysisResult }>) => {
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
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker!.postMessage({ ...request, id })
  })
}

const channels = (buffer: AudioBuffer) => ({
  left: buffer.getChannelData(0),
  right: buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0),
  sampleRate: buffer.sampleRate,
  columns: COLUMNS,
})

export const analyseBuffer = (buffer: AudioBuffer) => analyse(channels(buffer))

/** Works out the makeup gain and final loudness for one song with one set of controls. */
export async function calibrate(source: AudioBuffer, settings: MasterSettings, sourceLufs: number): Promise<AnalysisResult> {
  const preLimiter = await renderChain(source, { settings, sourceLufs, limiter: false })
  return analyse({ ...channels(preLimiter), limit: { targetLufs: settings.targetLufs, ceilingDb: CEILING_DBTP } })
}
