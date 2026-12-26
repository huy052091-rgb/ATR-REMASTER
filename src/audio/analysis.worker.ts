import { measureTone } from './audioAnalyzer'
import { dbToGain, integratedLufs, peakEnvelope, solveMakeup } from './kernels'
import type { WorkerRequest, WorkerResult } from './analysis'

const scope = self as unknown as { onmessage: unknown; postMessage(message: unknown, transfer: Transferable[]): void }

scope.onmessage = ({ data }: MessageEvent<WorkerRequest & { id: number }>) => {
  const { id, left, right, sampleRate, columns, limit } = data
  let result: WorkerResult
  if (limit) {
    const solved = solveMakeup(left, right, sampleRate, limit.targetLufs, dbToGain(limit.ceilingDb))
    result = { ...solved, peaks: peakEnvelope(solved.left, solved.right, columns), tone: null }
  } else {
    result = {
      left, right, makeupDb: 0,
      lufs: integratedLufs(left, right, sampleRate),
      peaks: peakEnvelope(left, right, columns),
      tone: measureTone(left, right, sampleRate),
    }
  }
  // The samples are handed back, not copied.
  scope.postMessage({ id, result }, [result.left.buffer, result.right.buffer])
}
