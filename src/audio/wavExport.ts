import { analyseBuffer, calibrate, type AnalysisResult } from './analysis'
import { measureChainLatency, renderChain } from './dspChain'
import type { MasterSettings } from './presets'

/** 24-bit PCM stereo WAV with TPDF dither. `skip` frames are dropped from the start. */
export function encodeWav24(
  left: Float32Array, right: Float32Array, sampleRate: number, skip = 0, random: () => number = Math.random,
): ArrayBuffer {
  const frames = left.length - skip
  const dataSize = frames * 6
  const out = new ArrayBuffer(44 + dataSize)
  const view = new DataView(out)
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 6, true)
  view.setUint16(32, 6, true)
  view.setUint16(34, 24, true)
  text(36, 'data')
  view.setUint32(40, dataSize, true)

  const bytes = new Uint8Array(out)
  let at = 44
  for (let i = skip; i < left.length; i++) {
    for (const sample of [left[i], right[i]]) {
      const dithered = Math.round(sample * 8388607 + random() - random())
      const v = Math.max(-8388608, Math.min(8388607, dithered))
      bytes[at++] = v & 255
      bytes[at++] = (v >> 8) & 255
      bytes[at++] = (v >> 16) & 255
    }
  }
  return out
}

/** Renders the full song offline and returns the file plus what was measured on it. */
export async function exportMaster(
  source: AudioBuffer, settings: MasterSettings, sourceLufs: number,
): Promise<{ blob: Blob; measured: AnalysisResult }> {
  const [{ makeupDb }, latency] = await Promise.all([
    calibrate(source, settings, sourceLufs),
    measureChainLatency(source.sampleRate),
  ])
  const rendered = await renderChain(source, { settings, sourceLufs, makeupDb }, latency)
  const measured = await analyseBuffer(rendered)
  const wav = encodeWav24(rendered.getChannelData(0), rendered.getChannelData(1), rendered.sampleRate, latency)
  return { blob: new Blob([wav], { type: 'audio/wav' }), measured }
}
