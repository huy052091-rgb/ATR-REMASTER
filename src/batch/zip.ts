import JSZip from 'jszip'
import { UserError } from '../errors'

export interface ZipEntry {
  name: string
  blob: Blob
}

const END_RECORD = 22
const LOCAL_HEADER = 30
const MAX_ZIP_BYTES = 0xffffffff

/** Adds " (2)", " (3)" to names already taken, ignoring case as Windows and macOS do. */
export function uniqueNames(names: readonly string[]): string[] {
  const taken = new Set<string>()
  return names.map((name) => {
    const dot = name.lastIndexOf('.')
    let candidate = name
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${name.slice(0, dot)} (${n})${name.slice(dot)}`
    taken.add(candidate.toLowerCase())
    return candidate
  })
}

/**
 * One ZIP of all songs, holding a single song in memory at a time.
 *
 * JSZip keeps every input and the finished archive in memory, which is over
 * 2 GB for 20 WAVs. So it zips the songs one by one, and only the headers it
 * wrote are kept: entries are stored uncompressed, so the bytes between them
 * are the original blobs, which the browser can keep on disk.
 */
export async function buildZip(entries: readonly ZipEntry[]): Promise<Blob> {
  if (entries.reduce((sum, { blob }) => sum + blob.size + 1024, 0) > MAX_ZIP_BYTES) {
    throw new UserError('Tổng dung lượng vượt 4 GB, quá giới hạn của file ZIP. Hãy tải lẻ từng bài hoặc xuất MP3.')
  }
  const names = uniqueNames(entries.map(({ name }) => name))
  const songs: BlobPart[] = []
  const directory: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  let directorySize = 0

  for (const [i, { blob }] of entries.entries()) {
    const single = new JSZip().file(names[i], await blob.arrayBuffer())
    const zip = new Uint8Array(await single.generateAsync({ type: 'arraybuffer', compression: 'STORE' }))
    const view = new DataView(zip.buffer)
    const headerSize = LOCAL_HEADER + view.getUint16(26, true) + view.getUint16(28, true)
    const recordStart = view.getUint32(zip.length - END_RECORD + 16, true)
    if (recordStart !== headerSize + blob.size) throw new Error('Unexpected ZIP layout')

    const record = zip.slice(recordStart, zip.length - END_RECORD)
    new DataView(record.buffer).setUint32(42, offset, true) // where this song's header now starts
    songs.push(zip.slice(0, headerSize), blob)
    directory.push(record)
    offset += recordStart
    directorySize += record.length
  }

  const end = new DataView(new ArrayBuffer(END_RECORD))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, directorySize, true)
  end.setUint32(16, offset, true)
  return new Blob([...songs, ...directory, end.buffer], { type: 'application/zip' })
}
