import { UserError } from '../errors'

const DEFAULT_RATE = 48000
const MAX_MINUTES = 15
const MP3_RATES: Record<number, readonly number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
}

const text = (bytes: Uint8Array, at: number, length = 4) => String.fromCharCode(...bytes.subarray(at, at + length))
const usable = (rate: number) => (rate >= 32000 && rate <= 96000 ? rate : DEFAULT_RATE)

interface Box {
  type: string
  start: number
  end: number
}

/** Child boxes of an MP4 container between two offsets. */
function* boxes(view: DataView, bytes: Uint8Array, start: number, end: number): Generator<Box> {
  for (let at = start; at + 8 <= end; ) {
    let size = view.getUint32(at)
    let header = 8
    if (size === 1 && at + 16 <= end) {
      size = Number(view.getBigUint64(at + 8))
      header = 16
    } else if (size === 0) {
      size = end - at
    }
    if (size < header) return
    yield { type: text(bytes, at + 4), start: at + header, end: Math.min(end, at + size) }
    at += size
  }
}

function mp4SampleRate(view: DataView, bytes: Uint8Array): number {
  const find = (parent: Box | undefined, type: string) =>
    parent && [...boxes(view, bytes, parent.start, parent.end)].find((box) => box.type === type)

  const moov = find({ type: '', start: 0, end: bytes.length }, 'moov')
  if (!moov) return DEFAULT_RATE
  for (const trak of boxes(view, bytes, moov.start, moov.end)) {
    if (trak.type !== 'trak') continue
    const mdia = find(trak, 'mdia')
    const handler = find(mdia, 'hdlr')
    if (!handler || text(bytes, handler.start + 8) !== 'soun') continue // cover art is a track too

    // First sample entry: a 16.16 fixed-point rate, 32 bytes in.
    const stsd = find(find(find(mdia, 'minf'), 'stbl'), 'stsd')
    let rate = stsd && stsd.start + 44 <= stsd.end ? view.getUint32(stsd.start + 8 + 32) >>> 16 : 0
    if (!rate) {
      // Rates above 65535 Hz do not fit there; the track's time scale has them.
      const mdhd = find(mdia, 'mdhd')
      if (mdhd) rate = view.getUint32(mdhd.start + (bytes[mdhd.start] === 1 ? 20 : 12))
    }
    // HE-AAC declares half of the rate it plays at.
    return usable(rate === 22050 || rate === 24000 ? rate * 2 : rate)
  }
  return DEFAULT_RATE
}

/**
 * Reads the sample rate from a WAV, FLAC, M4A or MP3 header. decodeAudioData
 * resamples to the context rate, so the context has to be created at the
 * song's own rate.
 */
export function sniffSampleRate(data: ArrayBuffer): number {
  const view = new DataView(data)
  const bytes = new Uint8Array(data)

  if (text(bytes, 0) === 'RIFF' && text(bytes, 8) === 'WAVE') {
    for (let at = 12; at + 16 <= bytes.length; ) {
      if (text(bytes, at) === 'fmt ') return usable(view.getUint32(at + 12, true))
      const size = view.getUint32(at + 4, true)
      at += 8 + size + (size % 2)
    }
    return DEFAULT_RATE
  }
  if (text(bytes, 4) === 'ftyp') return mp4SampleRate(view, bytes)

  // MP3, and now and then FLAC, can start with an ID3 tag.
  let start = 0
  if (text(bytes, 0, 3) === 'ID3' && bytes.length > 10) {
    start = 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9])
  }
  if (text(bytes, start) === 'fLaC' && start + 21 <= bytes.length) {
    // STREAMINFO always comes first: a 20-bit rate, 10 bytes into the block.
    const at = start + 18
    return usable((bytes[at] << 12) | (bytes[at + 1] << 4) | (bytes[at + 2] >> 4))
  }
  for (let i = start; i + 2 < Math.min(bytes.length, start + 8192); i++) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue
    const layer = (bytes[i + 1] >> 1) & 3
    const rate = MP3_RATES[(bytes[i + 1] >> 3) & 3]?.[(bytes[i + 2] >> 2) & 3]
    if (layer === 1 && rate) return usable(rate)
  }
  return DEFAULT_RATE
}

/** Decodes a song at its own sample rate. */
export async function decodeFile(file: File): Promise<AudioBuffer> {
  const data = await file.arrayBuffer()
  const ctx = new OfflineAudioContext(2, 1, sniffSampleRate(data))
  let buffer: AudioBuffer
  try {
    buffer = await ctx.decodeAudioData(data)
  } catch {
    throw new UserError('Trình duyệt không đọc được file này. Hãy dùng WAV, MP3, FLAC hoặc M4A.')
  }
  if (buffer.duration < 0.5) throw new UserError('File quá ngắn. Cần ít nhất nửa giây âm thanh.')
  if (buffer.duration > MAX_MINUTES * 60) throw new UserError(`File dài hơn ${MAX_MINUTES} phút. Hãy cắt ngắn trước khi nạp.`)
  return buffer
}
