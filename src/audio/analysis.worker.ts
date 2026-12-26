import { dbToGain, integratedLufs, peakEnvelope, solveMakeup, truePeakDb } from './kernels'
import type { AnalysisRequest, AnalysisResult } from './analysis'

const scope = self as unknown as { onmessage: unknown; postMessage(message: unknown): void }

scope.onmessage = ({ data }: MessageEvent<AnalysisRequest & { id: number }>) => {
  let { left, right } = data
  let makeupDb = 0
  let lufs: number
  if (data.limit) {
    const solved = solveMakeup(left, right, data.sampleRate, data.limit.targetLufs, dbToGain(data.limit.ceilingDb))
    ;({ left, right, makeupDb, lufs } = solved)
  } else {
    lufs = integratedLufs(left, right, data.sampleRate)
  }
  const result: AnalysisResult = {
    makeupDb, lufs, truePeakDb: truePeakDb(left, right), peaks: peakEnvelope(left, right, data.columns),
  }
  scope.postMessage({ id: data.id, result })
}
