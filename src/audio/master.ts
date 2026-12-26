import { UserError } from '../errors'
import { analyseBuffer, calibrate, renderPreLimiter, type AnalysisResult } from './analysis'
import { decodeFile } from './decode'
import { measureChainLatency } from './dspChain'
import Mp3Worker from './mp3.worker?worker'
import { CEILING_DBTP, type MasterSettings } from './presets'
import { measureTruePeakDb } from './truePeak'
import { encodeWav } from './wavExporter'

export type ExportFormat = 'wav24' | 'wav16' | 'mp3'

export interface Master {
  blob: Blob
  lufs: number
  /** Measured on the file as a player will decode it. */
  truePeakDb: number
}

export interface SourceInfo {
  duration: number
  lufs: number
}

/** MP3 compression reshapes peaks; starting this much lower usually avoids a second encode. */
const MP3_MARGIN_DB = 0.3
const MAX_ENCODES = 5

export const masteredName = (fileName: string, format: ExportFormat) =>
  `${fileName.replace(/\.[^.]+$/, '')}_Mastered.${format === 'mp3' ? 'mp3' : 'wav'}`

/** Loudness of a song, refusing one with nothing to master. */
export async function analyseSource(buffer: AudioBuffer): Promise<AnalysisResult> {
  const result = await analyseBuffer(buffer)
  if (!Number.isFinite(result.lufs)) throw new UserError('File này gần như im lặng nên không có gì để master.')
  return result
}

/** 320 kbps MP3 rates. Anything else has to be resampled first. */
export const mp3SampleRate = (rate: number) =>
  [32000, 44100, 48000].includes(rate) ? rate : rate % 11025 === 0 ? 44100 : 48000

/** Decoding resamples with a proper filter; playing a buffer at another rate only interpolates. */
const decodeAt = async (blob: Blob, sampleRate: number) =>
  new OfflineAudioContext(2, 1, sampleRate).decodeAudioData(await blob.arrayBuffer())

/** Encodes in a throwaway worker, so the encoder's memory is released with it. */
function encodeMp3InWorker(left: Float32Array, right: Float32Array, sampleRate: number): Promise<Blob> {
  const worker = new Mp3Worker()
  return new Promise<Blob>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<Blob>) => resolve(data)
    worker.onerror = (event) => reject(new Error(event.message || 'MP3 worker failed'))
    worker.postMessage({ left, right, sampleRate }, [left.buffer, right.buffer])
  }).finally(() => worker.terminate())
}

/** Renders the full song offline into a file that stays within the true-peak ceiling. */
export async function exportMaster(
  source: AudioBuffer, settings: MasterSettings, sourceLufs: number, format: ExportFormat,
): Promise<Master> {
  const { sampleRate } = source
  const latency = await measureChainLatency(sampleRate)
  const preLimiter = await renderPreLimiter(source, settings, sourceLufs, latency)

  if (format !== 'mp3') {
    const { left, right, lufs, truePeakDb } = await calibrate(preLimiter, settings.targetLufs)
    const wav = encodeWav(left.subarray(latency), right.subarray(latency), sampleRate, format === 'wav16' ? 16 : 24)
    return { blob: new Blob([wav], { type: 'audio/wav' }), lufs, truePeakDb }
  }

  const rate = mp3SampleRate(sampleRate)
  let limitDb = CEILING_DBTP - MP3_MARGIN_DB
  for (let pass = 1; ; pass++) {
    const master = await calibrate(preLimiter, settings.targetLufs, limitDb)
    let left = master.left.slice(latency)
    let right = master.right.slice(latency)
    if (rate !== sampleRate) {
      const resampled = await decodeAt(new Blob([encodeWav(left, right, sampleRate, 24)]), rate)
      left = resampled.getChannelData(0).slice()
      right = resampled.getChannelData(1).slice()
    }
    const blob = await encodeMp3InWorker(left, right, rate)
    const decoded = await decodeAt(blob, rate)
    const truePeakDb = await measureTruePeakDb(decoded.getChannelData(0), decoded.getChannelData(1), rate)
    if (truePeakDb <= CEILING_DBTP) return { blob, lufs: master.lufs, truePeakDb }
    if (pass === MAX_ENCODES) throw new UserError('MP3 của bài này vẫn vượt −1 dBTP sau nhiều lần nén. Hãy giảm độ lớn đích hoặc xuất WAV.')
    limitDb -= truePeakDb - CEILING_DBTP + 0.05
  }
}

/** File in, mastered file out. Nothing decoded outlives the call. */
export async function masterFile(
  file: File, settings: MasterSettings, format: ExportFormat, onAnalysed: (info: SourceInfo) => void,
): Promise<Master> {
  const source = await decodeFile(file)
  const { lufs } = await analyseSource(source)
  onAnalysed({ duration: source.duration, lufs })
  return exportMaster(source, settings, lufs, format)
}
